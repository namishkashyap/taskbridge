#!/usr/bin/env python3
"""
Task String hub - runs on your PC.

* Serves the Task String app to this PC  (http://localhost:8765)
  and to your phone over Wi-Fi / LAN    (https://<this-pc-ip>:8766).
* Keeps the master copy of your tasks in data/tasks.json and syncs every device.
  (data/ sits in the project folder, next to hub/ and web/.)
* Opens today's task list when you sign in / unlock your PC (once per day by default).
* Optional morning brief + reminders pushed to your phone (via ntfy).

No internet and no extra packages needed: Python 3.8+ standard library only.

Usage (from the project folder)
  python hub/server.py              start the hub (opens the dashboard the first time each day)
  python hub/server.py --open       also open the dashboard right now
  python hub/server.py --detach     make sure the hub runs in the background, open per policy, then exit
  python hub/server.py --no-open    never open a window from this run
  python hub/server.py --info       print addresses and the pairing code, then exit
  python hub/server.py --new-key    make a new pairing code (devices must pair again)
  python hub/server.py --stop       stop the running hub
  python hub/server.py --restore F  restore tasks from a backup file (hub must be stopped)
  python hub/server.py --version    print the version and exit
"""

import argparse
import base64
import datetime as dt
import hashlib
import hmac
import json
import logging
import logging.handlers
import math
import os
import re
import secrets
import shutil
import socket
import ssl
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import nearby
import updates
import winui

VERSION = "1.10.0"
HUB_DIR = os.path.dirname(os.path.abspath(__file__))
APP_DIR = os.path.dirname(HUB_DIR)          # project root: hub/, web/, data/, python/
WEB_DIR = os.path.join(APP_DIR, "web")

# pythonw.exe (no console window) has no stdout/stderr - give it harmless ones.
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w")


def user_data_dir():
    """Per-user data folder, used by installed copies (the Windows installer writes an 'installed' file)."""
    if os.name == "nt":
        base = os.environ.get("APPDATA") or os.path.join(os.path.expanduser("~"), "AppData", "Roaming")
        return os.path.join(base, "TaskBridge")
    if sys.platform == "darwin":
        return os.path.join(os.path.expanduser("~"), "Library", "Application Support", "TaskBridge")
    base = os.environ.get("XDG_DATA_HOME") or os.path.join(os.path.expanduser("~"), ".local", "share")
    return os.path.join(base, "taskbridge")


def pick_data_dir():
    d = os.environ.get("TASKBRIDGE_DATA")
    if not d:
        installed = os.path.isfile(os.path.join(APP_DIR, "installed"))
        d = user_data_dir() if installed else os.path.join(APP_DIR, "data")
    try:
        os.makedirs(d, exist_ok=True)
        probe = os.path.join(d, ".write-test")
        with open(probe, "w") as f:
            f.write("ok")
        os.remove(probe)
        return d
    except OSError:
        d = os.path.join(os.path.expanduser("~"), "TaskBridge-data")
        os.makedirs(d, exist_ok=True)
        return d


DATA_DIR = None  # set in main()


def say(msg=""):
    try:
        print(msg, flush=True)
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Small JSON file helpers
# ---------------------------------------------------------------------------

def read_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def write_json(path, obj):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


# ---------------------------------------------------------------------------
# Config, state, pairing key
# ---------------------------------------------------------------------------

KEY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I/L


def new_key():
    s = "".join(secrets.choice(KEY_ALPHABET) for _ in range(12))
    return "%s-%s-%s" % (s[:4], s[4:8], s[8:])


def norm_key(k):
    return re.sub(r"[^A-Z0-9]", "", (k or "").upper())


DEFAULT_CONFIG = {
    "httpPort": 8765,
    "httpsPort": 8766,
    "discoveryPort": nearby.PORT,   # UDP; phones find this PC through it (0 = off)
    "openOnSignIn": "daily",        # daily | always | never
    "openAs": "app",                # app = the Windows or Mac app, page = the page in a browser
    "appWindow": True,              # open that page as an app window (Chrome/Edge) instead of a tab
    "digestEnabled": True,
    "digestTime": "10:00",
    "openDashboardAtDigest": False,
    "ntfyUrl": "",                  # e.g. https://ntfy.sh/your-secret-topic
    "remindTimedTasks": True,
}

CFG = {}
CFG_LOCK = threading.Lock()


def config_path():
    return os.path.join(DATA_DIR, "config.json")


def load_config():
    cfg = dict(DEFAULT_CONFIG)
    cfg.update(read_json(config_path(), {}))
    if not cfg.get("syncKey"):
        cfg["syncKey"] = new_key()
    write_json(config_path(), cfg)
    CFG.clear()
    CFG.update(cfg)


def save_config():
    with CFG_LOCK:
        write_json(config_path(), CFG)


PUBLIC_CONFIG_FIELDS = {
    "openOnSignIn": lambda v: v if v in ("daily", "always", "never") else None,
    "openAs": lambda v: v if v in ("app", "page") else None,
    "appWindow": lambda v: bool(v),
    "digestEnabled": lambda v: bool(v),
    "digestTime": lambda v: v if isinstance(v, str) and re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", v) else None,
    "openDashboardAtDigest": lambda v: bool(v),
    "ntfyUrl": lambda v: v.strip() if isinstance(v, str) and (v.strip() == "" or re.match(r"^https?://\S{3,300}$", v.strip())) else None,
    "remindTimedTasks": lambda v: bool(v),
}


def public_config():
    return {k: CFG.get(k) for k in PUBLIC_CONFIG_FIELDS}


STATE_LOCK = threading.Lock()


def state_path():
    return os.path.join(DATA_DIR, "state.json")


def update_state(fn):
    """Read-modify-write data/state.json under a lock. fn(state) may return a value."""
    with STATE_LOCK:
        st = read_json(state_path(), {})
        out = fn(st)
        write_json(state_path(), st)
        return out


# ---------------------------------------------------------------------------
# Task store with last-writer-wins sync
# ---------------------------------------------------------------------------

DATE_RE = re.compile(r"\d{4}-\d{2}-\d{2}")
TIME_RE = re.compile(r"\d{2}:\d{2}")
REPEAT_RE = re.compile(r"w[0-6]{1,7}|[1-9][0-9]?(?:[dw]|[my](?:[1-9]|[12][0-9]|3[01])?)")  # see web/parser.js


def clean_task(t):
    if not isinstance(t, dict):
        return None
    tid = t.get("id")
    if not isinstance(tid, str) or not (1 <= len(tid) <= 64):
        return None

    def s(v, n):
        return v[:n] if isinstance(v, str) else ""

    def num(v):
        if isinstance(v, bool) or not isinstance(v, (int, float)):
            return None
        return int(v) if 0 <= v < 1e14 else None

    upd = num(t.get("updatedAt"))
    if upd is None:
        return None
    due = t.get("due")
    tm = t.get("time")
    rep = t.get("repeat")
    mins = num(t.get("mins"))
    return {
        "id": tid,
        "title": s(t.get("title"), 500),
        "notes": s(t.get("notes"), 5000),
        "due": due if isinstance(due, str) and DATE_RE.fullmatch(due) else None,
        "time": tm if isinstance(tm, str) and TIME_RE.fullmatch(tm) else None,
        "repeat": rep if isinstance(rep, str) and REPEAT_RE.fullmatch(rep) else None,
        "mins": mins if mins and mins <= 1440 else None,      # how long it takes
        "priority": "high" if t.get("priority") == "high" else "normal",
        "status": t.get("status") if t.get("status") in ("todo", "doing", "done") else "todo",
        "startedAt": num(t.get("startedAt")),
        "doneAt": num(t.get("doneAt")),
        "createdAt": num(t.get("createdAt")) or upd,
        "updatedAt": upd,
        "deleted": bool(t.get("deleted")),
        "device": s(t.get("device"), 64),
        "by": t["by"][:64] if isinstance(t.get("by"), str) else None,   # who added it; None: not said, see Store.sync
    }


def is_newer(a, b):
    return (a["updatedAt"], a.get("device") or "") > (b["updatedAt"], b.get("device") or "")


class Store:
    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        data = read_json(path, None)
        if not isinstance(data, dict) or "tasks" not in data:
            data = {"epoch": secrets.token_hex(8), "seq": 0, "tasks": {}}
        self.epoch = data.get("epoch") or secrets.token_hex(8)
        self.seq = int(data.get("seq") or 0)
        self.tasks = data.get("tasks") or {}
        old = [t for t in self.tasks.values() if not isinstance(t.get("by"), str)]
        if old:     # from before 1.8: nobody wrote down who added them. The new number lets every device hear of it
            self.seq += 1
            for t in old:
                t["by"], t["_seq"] = "", self.seq
        self._save()

    def _save(self):
        write_json(self.path, {"epoch": self.epoch, "seq": self.seq, "tasks": self.tasks})
        self._daily_backup()

    def _daily_backup(self):
        bdir = os.path.join(os.path.dirname(self.path), "backups")
        name = "tasks-%s.json" % dt.date.today().isoformat()
        target = os.path.join(bdir, name)
        if os.path.exists(target):
            return
        try:
            os.makedirs(bdir, exist_ok=True)
            shutil.copyfile(self.path, target)
            old = sorted(f for f in os.listdir(bdir) if f.startswith("tasks-"))
            for f in old[:-14]:
                os.remove(os.path.join(bdir, f))
        except OSError:
            pass

    @staticmethod
    def _public(t):
        return {k: v for k, v in t.items() if k != "_seq"}

    def _added_by(self, t, cur, did):
        """Who added a task is settled once: by the device that first sends it, not by later changes."""
        if cur is not None:
            return cur["by"]
        if t["by"] is not None:
            return t["by"]
        first = self.tasks.get(t["id"].split("~")[0])   # a repeating task stays with the device that began it
        if first:
            return first["by"]
        return did["as"] if t["device"] and t["device"] == did["id"] else ""

    def sync(self, changes, since, client_epoch, did="", as_id=None):
        """did is the device that asks; its new tasks are kept as added by as_id ("pc" for the apps on this PC)."""
        did = {"id": did, "as": did if as_id is None else as_id}
        with self.lock:
            if client_epoch and client_epoch != self.epoch:
                since = 0  # this hub's data was reset/replaced - send everything
            touched = set()
            changed = False
            for raw in changes if isinstance(changes, list) else []:
                t = clean_task(raw)
                if not t:
                    continue
                touched.add(t["id"])
                cur = self.tasks.get(t["id"])
                if cur is None or is_newer(t, cur):
                    self.seq += 1
                    t["by"] = self._added_by(t, cur, did)
                    if cur and "mins" not in raw:
                        t["mins"] = cur.get("mins")     # an app from before 1.10 leaves it out
                    t["_seq"] = self.seq
                    self.tasks[t["id"]] = t
                    changed = True
            if changed:
                self._save()
                if BOARD:
                    BOARD.touch()
            out = [self._public(t) for t in self.tasks.values()
                   if t.get("_seq", 0) > since or t["id"] in touched]
            return {"epoch": self.epoch, "seq": self.seq, "tasks": out}

    def snapshot(self):
        with self.lock:
            return [self._public(t) for t in self.tasks.values()]


STORE = None


def restore_backup(src, dest):
    """Put a backup (e.g. data/backups/tasks-2026-12-01.json) back as the hub's task file.

    The restored data gets a new epoch, so every device sends the hub all the tasks it has and
    the newest version of each task wins: restoring recovers lost tasks, it never deletes newer
    work from a phone. The file being replaced is kept as backups/pre-restore-<time>.json.
    Returns the number of tasks restored.
    """
    data = read_json(src, None)
    if not isinstance(data, dict) or not isinstance(data.get("tasks"), dict):
        raise ValueError("Could not read a Task String tasks file from %s" % src)
    tasks = {}
    for tid, raw in data["tasks"].items():
        t = clean_task(raw)
        if t and t["id"] == tid:
            t["_seq"] = raw.get("_seq") if isinstance(raw.get("_seq"), int) else 0
            tasks[tid] = t
    seq = max([int(data.get("seq") or 0)] + [t["_seq"] for t in tasks.values()])
    if os.path.exists(dest):
        bdir = os.path.join(os.path.dirname(dest), "backups")
        os.makedirs(bdir, exist_ok=True)
        shutil.copyfile(dest, os.path.join(bdir, "pre-restore-%s.json" % dt.datetime.now().strftime("%Y%m%d-%H%M%S")))
    write_json(dest, {"epoch": secrets.token_hex(8), "seq": seq, "tasks": tasks})
    return len(tasks)


# ---------------------------------------------------------------------------
# Network addresses
# ---------------------------------------------------------------------------

def _is_private_v4(ip):
    try:
        a, b, _, _ = (int(x) for x in ip.split("."))
    except ValueError:
        return False
    return (a == 10 or (a == 172 and 16 <= b <= 31) or (a == 192 and b == 168)
            or (a == 100 and 64 <= b <= 127))  # 100.64/10 = Tailscale & co.


def local_ips():
    """Private IPv4 addresses of this PC, most likely 'main' one first."""
    found = []

    def add(ip):
        if ip and _is_private_v4(ip) and ip not in found:
            found.append(ip)

    for probe in ("192.168.255.255", "10.255.255.255", "172.31.255.255", "8.8.8.8"):
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect((probe, 9))  # UDP connect sends nothing; it just picks a route
            add(s.getsockname()[0])
            s.close()
        except OSError:
            pass
    try:
        # A Mac may take 5 seconds to look up its own name, so there the routes above have to do.
        for info in [] if sys.platform == "darwin" else socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            add(info[4][0])
    except OSError:
        pass
    # Prefer the address used for the default route (internet), if any.
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 9))
        main = s.getsockname()[0]
        s.close()
        if main in found:
            found.remove(main)
            found.insert(0, main)
    except OSError:
        pass
    return found


def host_label():
    name = socket.gethostname().split(".")[0]
    return re.sub(r"[^A-Za-z0-9-]", "", name) or "pc"


# ---------------------------------------------------------------------------
# A tiny certificate authority in pure Python (RSA-2048, SHA-256).
#
# The phone needs HTTPS for offline mode and the voice button. We create a
# private CA (installed once on the phone) that is *name constrained*: it can
# only vouch for private LAN addresses and *.local names, never for real
# websites - so installing it on your phone cannot be abused for other sites.
# ---------------------------------------------------------------------------

SMALL_PRIMES = [p for p in range(3, 2000) if all(p % q for q in range(2, int(p ** 0.5) + 1))]


def _probable_prime(n, rounds=40):
    for p in SMALL_PRIMES:
        if n % p == 0:
            return n == p
    d, s = n - 1, 0
    while d % 2 == 0:
        d //= 2
        s += 1
    for _ in range(rounds):
        a = secrets.randbelow(n - 3) + 2
        x = pow(a, d, n)
        if x in (1, n - 1):
            continue
        for _ in range(s - 1):
            x = pow(x, 2, n)
            if x == n - 1:
                break
        else:
            return False
    return True


def _gen_prime(bits):
    while True:
        c = secrets.randbits(bits) | (3 << (bits - 2)) | 1
        if _probable_prime(c):
            return c


def gen_rsa(bits=2048):
    e = 65537
    while True:
        p, q = _gen_prime(bits // 2), _gen_prime(bits // 2)
        if p == q:
            continue
        n = p * q
        phi = (p - 1) * (q - 1)
        if n.bit_length() != bits or math.gcd(e, phi) != 1:
            continue
        d = pow(e, -1, phi)
        return {"n": n, "e": e, "d": d, "p": p, "q": q,
                "dp": d % (p - 1), "dq": d % (q - 1), "qi": pow(q, -1, p)}


def _len(n):
    if n < 0x80:
        return bytes([n])
    b = n.to_bytes((n.bit_length() + 7) // 8, "big")
    return bytes([0x80 | len(b)]) + b


def _tlv(tag, body):
    return bytes([tag]) + _len(len(body)) + body


def der_int(v):
    return _tlv(0x02, v.to_bytes(max(1, (v.bit_length() + 8) // 8), "big"))


def der_seq(*items):
    return _tlv(0x30, b"".join(items))


def der_set(*items):
    return _tlv(0x31, b"".join(items))


def der_oid(dotted):
    parts = [int(x) for x in dotted.split(".")]
    body = bytes([40 * parts[0] + parts[1]])
    for p in parts[2:]:
        enc = [p & 0x7F]
        p >>= 7
        while p:
            enc.insert(0, 0x80 | (p & 0x7F))
            p >>= 7
        body += bytes(enc)
    return _tlv(0x06, body)


DER_NULL = b"\x05\x00"


def der_utf8(s):
    return _tlv(0x0C, s.encode("utf-8"))


def der_bits(b, unused=0):
    return _tlv(0x03, bytes([unused]) + b)


def der_octets(b):
    return _tlv(0x04, b)


def der_time(t):
    if t.year < 2050:
        return _tlv(0x17, t.strftime("%y%m%d%H%M%SZ").encode())
    return _tlv(0x18, t.strftime("%Y%m%d%H%M%SZ").encode())


def der_ctx(n, body, constructed=True):
    return _tlv((0xA0 if constructed else 0x80) | n, body)


def der_name(cn, org="TaskBridge"):
    return der_seq(
        der_set(der_seq(der_oid("2.5.4.10"), der_utf8(org))),
        der_set(der_seq(der_oid("2.5.4.3"), der_utf8(cn))),
    )


def rsa_pub_der(key):
    return der_seq(der_int(key["n"]), der_int(key["e"]))


def spki(key):
    return der_seq(der_seq(der_oid("1.2.840.113549.1.1.1"), DER_NULL), der_bits(rsa_pub_der(key)))


def key_id(key):
    return hashlib.sha1(rsa_pub_der(key)).digest()


def ext(oid, value, critical=False):
    parts = [der_oid(oid)]
    if critical:
        parts.append(_tlv(0x01, b"\xff"))
    parts.append(der_octets(value))
    return der_seq(*parts)


SIG_ALG = der_seq(der_oid("1.2.840.113549.1.1.11"), DER_NULL)  # sha256WithRSAEncryption


def rsa_sign(key, data):
    digest_info = bytes.fromhex("3031300d060960864801650304020105000420") + hashlib.sha256(data).digest()
    k = (key["n"].bit_length() + 7) // 8
    em = b"\x00\x01" + b"\xff" * (k - len(digest_info) - 3) + b"\x00" + digest_info
    m = int.from_bytes(em, "big")
    # CRT for speed
    s1 = pow(m, key["dp"], key["p"])
    s2 = pow(m, key["dq"], key["q"])
    h = (key["qi"] * (s1 - s2)) % key["p"]
    s = s2 + h * key["q"]
    return s.to_bytes(k, "big")


def make_cert(subject_cn, subject_key, issuer_cn, issuer_key, days, extensions):
    now = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    tbs = der_seq(
        der_ctx(0, der_int(2)),                      # X.509 v3
        der_int(secrets.randbits(126) | (1 << 125)),  # serial
        SIG_ALG,
        der_name(issuer_cn),
        der_seq(der_time(now - dt.timedelta(hours=1)), der_time(now + dt.timedelta(days=days))),
        der_name(subject_cn),
        spki(subject_key),
        der_ctx(3, der_seq(*extensions)),
    )
    return der_seq(tbs, SIG_ALG, der_bits(rsa_sign(issuer_key, tbs)))


def pem(kind, der):
    b64 = base64.b64encode(der).decode()
    lines = [b64[i:i + 64] for i in range(0, len(b64), 64)]
    return "-----BEGIN %s-----\n%s\n-----END %s-----\n" % (kind, "\n".join(lines), kind)


def key_to_pem(key):
    der = der_seq(*(der_int(key[k]) if k != "v" else der_int(0)
                    for k in ("v", "n", "e", "d", "p", "q", "dp", "dq", "qi")))
    return pem("RSA PRIVATE KEY", der)


def _read_tlv(b, i):
    tag = b[i]
    ln = b[i + 1]
    i += 2
    if ln & 0x80:
        nb = ln & 0x7F
        ln = int.from_bytes(b[i:i + nb], "big")
        i += nb
    return tag, b[i:i + ln], i + ln


def key_from_pem(text):
    der = base64.b64decode("".join(l for l in text.splitlines() if l and not l.startswith("-----")))
    _, body, _ = _read_tlv(der, 0)
    vals, i = [], 0
    while i < len(body):
        _, v, i = _read_tlv(body, i)
        vals.append(int.from_bytes(v, "big"))
    _, n, e, d, p, q, dp, dq, qi = vals[:9]
    return {"n": n, "e": e, "d": d, "p": p, "q": q, "dp": dp, "dq": dq, "qi": qi}


def ip_bytes(ip):
    return bytes(int(x) for x in ip.split("."))


# Where the CA is allowed to vouch for: private IPv4 ranges + localhost + *.local
CA_PERMITTED_IPS = [("10.0.0.0", "255.0.0.0"), ("172.16.0.0", "255.240.0.0"),
                    ("192.168.0.0", "255.255.0.0"), ("100.64.0.0", "255.192.0.0"),
                    ("127.0.0.0", "255.0.0.0")]
CA_PERMITTED_DNS = ["local", "localhost"]


class Certs:
    LEAF_DAYS = 397

    def __init__(self, cert_dir):
        self.dir = cert_dir
        os.makedirs(cert_dir, exist_ok=True)
        self.ca_key_path = os.path.join(cert_dir, "ca.key")
        self.ca_cert_path = os.path.join(cert_dir, "ca.crt")
        self.ca_info_path = os.path.join(cert_dir, "ca.json")
        self.leaf_key_path = os.path.join(cert_dir, "server.key")
        self.leaf_cert_path = os.path.join(cert_dir, "server.crt")
        self.leaf_info_path = os.path.join(cert_dir, "server.json")

    def _ensure_ca(self):
        info = read_json(self.ca_info_path, None)
        if info and os.path.exists(self.ca_key_path) and os.path.exists(self.ca_cert_path):
            return info
        say("Creating your private certificate authority (one time, a few seconds)...")
        key = gen_rsa()
        cn = "TaskBridge Local CA (%s)" % host_label()
        subtrees = b"".join(der_seq(_tlv(0x87, ip_bytes(a) + ip_bytes(m))) for a, m in CA_PERMITTED_IPS)
        subtrees += b"".join(der_seq(_tlv(0x82, d.encode())) for d in CA_PERMITTED_DNS)
        exts = [
            ext("2.5.29.19", der_seq(_tlv(0x01, b"\xff"), der_int(0)), critical=True),  # CA:TRUE, pathlen 0
            ext("2.5.29.15", der_bits(bytes([0x86]), unused=1), critical=True),          # digitalSignature, keyCertSign, cRLSign
            ext("2.5.29.30", der_seq(der_ctx(0, subtrees)), critical=True),              # name constraints
            ext("2.5.29.14", der_octets(key_id(key))),
        ]
        cert = make_cert(cn, key, cn, key, 3650, exts)
        with open(self.ca_key_path, "w") as f:
            f.write(key_to_pem(key))
        try:
            os.chmod(self.ca_key_path, 0o600)
        except OSError:
            pass
        with open(self.ca_cert_path, "w") as f:
            f.write(pem("CERTIFICATE", cert))
        info = {"cn": cn, "created": int(time.time())}
        write_json(self.ca_info_path, info)
        for p in (self.leaf_info_path,):  # force a new server certificate
            if os.path.exists(p):
                os.remove(p)
        return info

    def ensure(self, ips):
        """Make sure CA + server certificate exist and cover `ips`. Returns True if the server cert changed."""
        ca = self._ensure_ca()
        info = read_json(self.leaf_info_path, {})
        have_ips = info.get("ips") or []
        fresh = info.get("notAfter", 0) - time.time() > 30 * 86400
        files = os.path.exists(self.leaf_cert_path) and os.path.exists(self.leaf_key_path)
        if files and fresh and set(ips) <= set(have_ips):
            return False
        all_ips = list(dict.fromkeys(list(ips) + have_ips))[:16]  # keep old networks too (home Wi-Fi + hotspot)
        dns = ["localhost", host_label().lower() + ".local"]
        san = b"".join(_tlv(0x82, d.encode()) for d in dns)
        san += b"".join(_tlv(0x87, ip_bytes(ip)) for ip in ["127.0.0.1"] + all_ips)
        ca_key = key_from_pem(open(self.ca_key_path).read())
        key = gen_rsa()
        exts = [
            ext("2.5.29.19", der_seq(), critical=True),
            ext("2.5.29.15", der_bits(bytes([0xA0]), unused=5), critical=True),  # digitalSignature, keyEncipherment
            ext("2.5.29.37", der_seq(der_oid("1.3.6.1.5.5.7.3.1"))),            # serverAuth
            ext("2.5.29.17", der_seq(san)),
            ext("2.5.29.14", der_octets(key_id(key))),
            ext("2.5.29.35", der_seq(_tlv(0x80, key_id(ca_key)))),
        ]
        cert = make_cert(dns[1], key, ca["cn"], ca_key, self.LEAF_DAYS, exts)
        with open(self.leaf_key_path, "w") as f:
            f.write(key_to_pem(key))
        try:
            os.chmod(self.leaf_key_path, 0o600)
        except OSError:
            pass
        with open(self.leaf_cert_path, "w") as f:
            f.write(pem("CERTIFICATE", cert))
        write_json(self.leaf_info_path, {"ips": all_ips, "dns": dns,
                                         "notAfter": int(time.time() + self.LEAF_DAYS * 86400)})
        return True

    def context(self):
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.load_cert_chain(self.leaf_cert_path, self.leaf_key_path)
        return ctx

    def ca_pem(self):
        try:
            with open(self.ca_cert_path, "rb") as f:
                return f.read()
        except OSError:
            return None

    def ca_fingerprint(self):
        """SHA-256 of the CA certificate (DER), lowercase hex. The Android app pins this."""
        data = self.ca_pem()
        if not data:
            return ""
        body = b"".join(l for l in data.splitlines() if l and not l.startswith(b"-----"))
        return hashlib.sha256(base64.b64decode(body)).hexdigest()


CERTS = None


# ---------------------------------------------------------------------------
# Opening the dashboard on this PC
# ---------------------------------------------------------------------------

def local_url():
    return "http://localhost:%d/" % CFG["httpPort"]


def find_app_browser():
    if sys.platform == "win32":
        env = os.environ.get
        cands = [
            (env("ProgramFiles", ""), "Google", "Chrome", "Application", "chrome.exe"),
            (env("ProgramFiles(x86)", ""), "Google", "Chrome", "Application", "chrome.exe"),
            (env("LOCALAPPDATA", ""), "Google", "Chrome", "Application", "chrome.exe"),
            (env("ProgramFiles(x86)", ""), "Microsoft", "Edge", "Application", "msedge.exe"),
            (env("ProgramFiles", ""), "Microsoft", "Edge", "Application", "msedge.exe"),
        ]
        for parts in cands:
            if parts[0]:
                p = os.path.join(*parts)
                if os.path.isfile(p):
                    return p
        return None
    if sys.platform == "darwin":
        for p in ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
                  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
                  "/Applications/Chromium.app/Contents/MacOS/Chromium"):
            if os.path.isfile(p):
                return p
        return None
    for name in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser",
                 "microsoft-edge", "brave-browser"):
        p = shutil.which(name)
        if p:
            return p
    return None


def _detach_kwargs():
    if os.name == "nt":
        return {"creationflags": 0x00000008 | 0x00000200}  # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
    return {"start_new_session": True}


def native_app():
    """The Windows app (desktop/Windows), when this copy of Task String has it."""
    exe = os.path.join(APP_DIR, "app", "Task String.exe")
    return exe if os.name == "nt" and os.path.isfile(exe) else None


def open_dashboard():
    url = local_url()
    app = native_app() if CFG.get("openAs", "app") == "app" else None
    if app:
        try:    # it shows its window if it is open already
            subprocess.Popen([app, "--hub", url], cwd=os.path.dirname(app), stdin=subprocess.DEVNULL,
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True, **_detach_kwargs())
            logging.info("Opened the Windows app")
            return
        except OSError:
            logging.exception("The Windows app did not start; opening the page")
    exe = find_app_browser() if CFG.get("appWindow", True) else None
    if exe:
        try:
            subprocess.Popen([exe, "--app=" + url], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                             stderr=subprocess.DEVNULL, close_fds=True, **_detach_kwargs())
            logging.info("Opened dashboard (%s)", os.path.basename(exe))
            return
        except OSError:
            pass
    webbrowser.open(url)
    logging.info("Opened dashboard (default browser)")


def open_per_policy(force=False):
    policy = CFG.get("openOnSignIn", "daily")
    if force:
        open_dashboard()
        update_state(lambda st: st.__setitem__("lastOpened", dt.date.today().isoformat()))
        return
    if policy == "never":
        return
    today = dt.date.today().isoformat()

    def check(st):
        if policy == "daily" and st.get("lastOpened") == today:
            return False
        st["lastOpened"] = today
        return True

    if update_state(check):
        open_dashboard()


# ---------------------------------------------------------------------------
# Morning brief + reminders (pushed to the phone through ntfy, optional)
# ---------------------------------------------------------------------------

def brief_text(tasks, today):
    live = [t for t in tasks if not t.get("deleted")]
    open_ = [t for t in live if t["status"] != "done"]
    doing = [t for t in open_ if t["status"] == "doing"]
    overdue = [t for t in open_ if t["status"] != "doing" and t.get("due") and t["due"] < today]
    due_today = [t for t in open_ if t["status"] != "doing" and t.get("due") == today]
    pending = [t for t in open_ if t["status"] != "doing" and not t.get("due")]
    head = "%d due today, %d in progress, %d overdue, %d pending" % (
        len(due_today), len(doing), len(overdue), len(pending))
    lines = [head]
    key = lambda t: (t.get("time") or "99:99", t.get("priority") != "high", t.get("createdAt") or 0)
    for t in sorted(doing, key=key):
        lines.append("▶ " + t["title"])
    for t in sorted(overdue, key=lambda t: (t["due"], key(t))):
        lines.append("⚠ " + t["title"] + " (was due " + t["due"][5:] + ")")
    for t in sorted(due_today, key=key):
        lines.append("• " + t["title"] + (" at " + t["time"] if t.get("time") else ""))
    if len(lines) > 12:
        lines = lines[:12] + ["… and %d more" % (len(lines) - 12)]
    return "\n".join(lines)


def lan_app_url():
    ips = local_ips()
    if ips and CERTS and CERTS.ca_pem():
        return "https://%s:%d/" % (ips[0], CFG["httpsPort"])
    if ips:
        return "http://%s:%d/" % (ips[0], CFG["httpPort"])
    return local_url()


def send_ntfy(title, message, tags="memo"):
    url = CFG.get("ntfyUrl")
    if not url:
        return False, "No ntfy address set"
    req = urllib.request.Request(url, data=message.encode("utf-8"), method="POST", headers={
        "Title": title.encode("ascii", "ignore").decode(),
        "Tags": tags,
        "Click": lan_app_url(),
    })
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return 200 <= r.status < 300, "HTTP %d" % r.status
    except Exception as e:  # network down etc.
        logging.info("ntfy failed: %s", e)
        return False, str(e)


def maybe_digest():
    if not CFG.get("digestEnabled"):
        return
    now = dt.datetime.now()
    try:
        hh, mm = (int(x) for x in CFG.get("digestTime", "10:00").split(":"))
    except ValueError:
        return
    target = now.replace(hour=hh, minute=mm, second=0, microsecond=0)
    today = now.date().isoformat()
    if now < target:
        return

    def claim(st):
        if st.get("lastDigest") == today:
            return False
        st["lastDigest"] = today
        return True

    if not update_state(claim):
        return
    if now - target > dt.timedelta(hours=3):
        return  # PC was off at brief time; don't send a stale "good morning"
    logging.info("Morning brief time")
    if CFG.get("openDashboardAtDigest"):
        open_dashboard()
    if CFG.get("ntfyUrl"):
        send_ntfy("Good morning - your tasks for today", brief_text(STORE.snapshot(), today), "sunrise")


def maybe_remind():
    if not (CFG.get("ntfyUrl") and CFG.get("remindTimedTasks")):
        return
    now = dt.datetime.now()
    today = now.date().isoformat()
    due = []
    for t in STORE.snapshot():
        if t.get("deleted") or t["status"] == "done" or t.get("due") != today or not t.get("time"):
            continue
        at = dt.datetime.combine(now.date(), dt.time(*(int(x) for x in t["time"].split(":"))))
        if at <= now < at + dt.timedelta(minutes=30):
            due.append(t)
    if not due:
        return

    def claim(st):
        r = st.get("reminded") or {}
        if r.get("date") != today:
            r = {"date": today, "ids": []}
        fresh = [t for t in due if t["id"] not in r["ids"]]
        r["ids"] += [t["id"] for t in fresh]
        st["reminded"] = r
        return fresh

    for t in update_state(claim):
        send_ntfy("Reminder: " + t["title"][:80], t["title"] + " - " + t["time"], "alarm_clock")


# ---------------------------------------------------------------------------
# HTTP(S) server
# ---------------------------------------------------------------------------

MIME = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8", ".woff2": "font/woff2", ".png": "image/png", ".svg": "image/svg+xml",
        ".ico": "image/x-icon", ".json": "application/json", ".webmanifest": "application/manifest+json",
        ".txt": "text/plain; charset=utf-8", ".apk": "application/vnd.android.package-archive"}

# Where the hub looks for the Android app it offers to phones (installed copy first, then a local build)
APK_PATHS = [os.path.join(APP_DIR, "android", "TaskBridge.apk"),
             os.path.join(APP_DIR, "android", "build", "TaskBridge.apk")]
STOP = threading.Event()


def apk_path():
    for p in APK_PATHS:
        if os.path.isfile(p):
            return p
    return None

CSP = ("default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
       "script-src 'self'; connect-src 'self' https: http:; object-src 'none'; base-uri 'self'")

CORS = {"Access-Control-Allow-Origin": "*"}


class Limiter:
    """Slows down anyone guessing the pairing code."""

    def __init__(self):
        self.fails = {}
        self.lock = threading.Lock()

    def blocked(self, ip):
        with self.lock:
            n, since = self.fails.get(ip, (0, 0))
            if time.time() - since > 600:
                self.fails.pop(ip, None)
                return False
            return n >= 20

    def fail(self, ip):
        with self.lock:
            n, since = self.fails.get(ip, (0, time.time()))
            self.fails[ip] = (n + 1, since)


LIMITER = Limiter()
HTTPS_SERVER = None


# ---------------------------------------------------------------------------
# Phones: finding, pairing, and who is connected (see nearby.py)
# ---------------------------------------------------------------------------

TRAY = None
DISCOVERY = None
LAN_SEEN = threading.Event()    # set once any other device has reached this PC: the firewall lets phones in
DEVICES_LOCK = threading.Lock()
DEVICES = {}                    # device id -> {"name", "lastSeen"}
IDS = {}                        # device id or "pc" -> {"code", "name"}


def ca_fp():
    return CERTS.ca_fingerprint() if CERTS and HTTPS_SERVER else ""


def hub_card():
    """What this PC tells anyone on the network who asks. Nothing secret."""
    fp = ca_fp()
    return {"id": nearby.hub_id(fp), "name": host_label(), "http": CFG["httpPort"], "https": CFG["httpsPort"],
            "fp": fp, "v": VERSION}


def give_id(did, name):
    """Every device gets a number of 4 digits that no other one has, for people to tell them apart. It opens nothing.

    Kept in state.json for good, so that a device that was away for long still has its number and its tasks a name.
    """
    def f(st):
        ids = st.get("ids") if isinstance(st.get("ids"), dict) else {}
        had = ids.get(did)
        if had and had["name"] == name or not had and len(ids) >= 500:
            return None
        used = {v["code"] for v in ids.values()}
        code = had["code"] if had else next(c for c in iter(lambda: str(1000 + secrets.randbelow(9000)), "") if c not in used)
        ids[did] = {"code": code, "name": name}
        st["ids"] = ids
        return ids
    if (IDS.get(did) or {}).get("name") == name:
        return
    now = update_state(f)
    if now:
        IDS.update(now)
        if BOARD:
            BOARD.touch()


def id_list():
    return [dict(v, id=k) for k, v in sorted(list(IDS.items()), key=lambda x: (x[0] != "pc", x[1]["name"].lower(), x[1]["code"]))]


def device_seen(did, name):
    """A phone synced. Remembered so the PC can show who is connected."""
    if not isinstance(did, str) or not 1 <= len(did) <= 64 or not isinstance(name, str):
        return
    give_id(did, nearby.clean_name(name))
    now = int(time.time())
    with DEVICES_LOCK:
        old = DEVICES.get(did)
        DEVICES[did] = {"name": nearby.clean_name(name), "lastSeen": now}
        if old and old["name"] == DEVICES[did]["name"] and now - old.get("saved", 0) < 300:
            DEVICES[did]["saved"] = old.get("saved", 0)
            return
        DEVICES[did]["saved"] = now
        for k in sorted(DEVICES, key=lambda k: -DEVICES[k]["lastSeen"])[20:]:
            del DEVICES[k]
        keep = {k: {"name": v["name"], "lastSeen": v["lastSeen"]} for k, v in DEVICES.items()}
    update_state(lambda st: st.__setitem__("devices", keep))


def device_list():
    now = time.time()
    with DEVICES_LOCK:
        out = [{"id": k, "name": v["name"], "lastSeen": v["lastSeen"], "online": now - v["lastSeen"] < 30}
               for k, v in DEVICES.items() if now - v["lastSeen"] < 60 * 86400]
    return sorted(out, key=lambda d: -d["lastSeen"])


def phone_event(event, phone):
    """Tell the person at the PC, with a Windows notification they can click."""
    name = phone["name"]
    logging.info("Phone %s: %s", event, name)

    def connect():
        p = PAIRINGS.answer(phone["id"], True)
        if p is None:
            TRAY.notify("%s is no longer nearby" % name, "Open Task String on the phone and try again.", open_dashboard)
        elif p["state"] != "connected" and event == "available":
            TRAY.notify("Now tap Connect on %s" % name, "The phone shows the same number: %s" % p["code"])

    if event == "connected":
        shown = TRAY and TRAY.notify("%s is connected" % name, "Your tasks now stay in sync on both.", open_dashboard)
    elif event == "available":
        shown = TRAY and TRAY.notify("%s is available" % name,
                                     "Click here to connect it. The phone shows the number %s." % phone["code"], connect)
    else:
        shown = TRAY and TRAY.notify("%s wants to connect" % name,
                                     "Click here to connect. The phone shows the number %s." % phone["code"], connect)
        if not shown:
            open_dashboard()    # no notifications on this system: show the question in the app instead


class Board:
    """What the devices share besides tasks: the look of the wall, a wish for another one, and texts sent to a device.

    Kept in state.json. wait() lets a device hear of news at once instead of asking every few seconds.
    """
    KEEP = 50                   # texts
    DAYS = 7
    WORD = re.compile(r"[A-Za-z]{1,20}")
    HEX = re.compile(r"#?[0-9A-Fa-f]{6}")

    def __init__(self):
        self.news = threading.Condition()
        self.rev = 0
        self.waiting = 0
        st = read_json(state_path(), {})
        b = st.get("board") if isinstance(st.get("board"), dict) else {}
        self.look = b.get("look") if isinstance(b.get("look"), dict) else None
        self.wish = b.get("wish") if isinstance(b.get("wish"), dict) else None
        self.texts = [t for t in b.get("texts") or [] if isinstance(t, dict) and t.get("id")]

    def touch(self):
        with self.news:
            self.rev += 1
            self.news.notify_all()

    def _keep(self):
        old = (time.time() - self.DAYS * 86400) * 1000
        self.texts = [t for t in self.texts if t["at"] > old][-self.KEEP:]
        b = {"look": self.look, "wish": self.wish, "texts": self.texts}
        update_state(lambda st: st.__setitem__("board", b))
        self.rev += 1
        self.news.notify_all()

    def clean_look(self, v):
        c = v.get("colors") if isinstance(v, dict) else None
        if not isinstance(c, list) or len(c) != 6 or not all(isinstance(x, str) and self.HEX.fullmatch(x) for x in c):
            return None
        kit = {}
        for k, x in (v.get("kit") if isinstance(v.get("kit"), dict) else {}).items():
            if k == "corner" and isinstance(x, int) and not isinstance(x, bool):
                kit[k] = max(0, min(40, x))
            elif isinstance(x, str) and self.WORD.fullmatch(k) and self.WORD.fullmatch(x) and len(kit) < 20:
                kit[k] = x
        return {"name": str(v.get("name") or "")[:40], "colors": [x.lstrip("#").upper() for x in c], "kit": kit}

    def set_look(self, v):
        look = self.clean_look(v)
        if not look:
            return False
        with self.news:
            if look != self.look:
                self.look = look
                self._keep()
        return True

    def set_wish(self, name):
        if not isinstance(name, str) or not 1 <= len(name) <= 40:
            return False
        with self.news:
            self.wish = {"name": name, "at": int(time.time() * 1000)}
            self._keep()
        return True

    def send(self, to, text, sender, name):
        text = text.strip()[:5000] if isinstance(text, str) else ""
        if not text or not isinstance(to, str) or not 1 <= len(to) <= 64:
            return None
        t = {"id": secrets.token_hex(8), "to": to, "from": str(sender or "")[:64], "name": nearby.clean_name(str(name or "")) or "A device",
             "text": text, "at": int(time.time() * 1000)}
        with self.news:
            self.texts.append(t)
            self._keep()
        if to == "pc" and TRAY:
            TRAY.notify("From %s" % t["name"], text if len(text) <= 180 else text[:179] + "\u2026", open_dashboard)
        return t

    def drop(self, to, ids):
        with self.news:
            self.texts = [t for t in self.texts if not (t["to"] == to and t["id"] in ids)]
            self._keep()

    def view(self, did):
        with self.news:
            return {"rev": self.rev, "look": self.look, "texts": [t for t in self.texts if t["to"] == did]}

    def wait(self, rev, seconds):
        """Until something is new since rev. At most 24 devices wait; the next one is answered at once."""
        end = time.time() + seconds
        with self.news:
            if self.waiting >= 24:
                return
            self.waiting += 1
            try:
                while self.rev == rev and not STOP.is_set():
                    left = end - time.time()
                    if left <= 0:
                        return
                    self.news.wait(min(left, 2))
            finally:
                self.waiting -= 1


BOARD = None
PAIRINGS = nearby.Pairings(ca_fp, lambda: CFG["syncKey"], phone_event)


class Handler(BaseHTTPRequestHandler):
    server_version = "TaskBridge/" + VERSION
    sys_version = ""
    protocol_version = "HTTP/1.1"
    timeout = 30

    def log_message(self, fmt, *args):
        pass

    def setup(self):
        super().setup()
        if not self.client_address[0].startswith("127."):
            LAN_SEEN.set()

    # -- helpers --
    def _send(self, code, body=b"", ctype="application/json; charset=utf-8", headers=None):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, code, obj, cors=True):
        body = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self._send(code, body, headers=dict(CORS, **{"Cache-Control": "no-store"}) if cors else {"Cache-Control": "no-store"})

    MAX_BODY = 5 * 1024 * 1024

    def _read_body(self):
        """The raw request body. Always read before answering: closing a connection with unread data makes
        the OS reset it, and the client would see "connection reset" instead of our answer (e.g. 401)."""
        if "chunked" in (self.headers.get("Transfer-Encoding") or "").lower():
            return self._read_chunked()
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            raise ValueError("bad length")
        if n < 0 or n > self.MAX_BODY:
            raise ValueError("too large")
        return self.rfile.read(n) if n else b""

    def _read_chunked(self):
        # Some HTTP clients send bodies in chunks without a Content-Length. Reading such a body as empty
        # would make a sync look successful while nothing arrived, so read it properly.
        out = bytearray()
        while True:
            line = self.rfile.readline(1024)
            if not line:
                raise ValueError("truncated body")
            size = int(line.split(b";", 1)[0].strip() or b"x", 16)
            if size == 0:
                while self.rfile.readline(1024) not in (b"\r\n", b"\n", b""):
                    pass  # trailers
                return bytes(out)
            if len(out) + size > self.MAX_BODY:
                raise ValueError("too large")
            out += self.rfile.read(size)
            self.rfile.readline(1024)  # CRLF after each chunk

    def _authed(self):
        ip = self.client_address[0]
        if LIMITER.blocked(ip):
            return False
        ok = hmac.compare_digest(norm_key(self.headers.get("X-TaskBridge-Key")), norm_key(CFG["syncKey"]))
        if not ok:
            LIMITER.fail(ip)
        return ok

    def _is_local_request(self):
        ip = self.client_address[0]
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0].strip("[]").lower()
        return ip in ("127.0.0.1", "::1", "::ffff:127.0.0.1") and host in ("localhost", "127.0.0.1", "::1")

    # -- routing --
    def do_OPTIONS(self):
        if self.path.startswith("/api/"):
            self._send(204, b"", "text/plain", dict(CORS, **{
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type, X-TaskBridge-Key",
                "Access-Control-Allow-Private-Network": "true",
                "Access-Control-Max-Age": "600",
            }))
        else:
            self._send(404, b"not found", "text/plain")

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        parts = urllib.parse.urlsplit(self.path)
        path = urllib.parse.unquote(parts.path)
        query = urllib.parse.parse_qs(parts.query)
        if path == "/api/ping":
            return self._json(200, {"app": "taskbridge", "version": VERSION, "name": host_label(), "hub": hub_card(),
                                    "paired": bool(self.headers.get("X-TaskBridge-Key")) and self._authed()})
        if path == "/api/config":
            if not self._authed():
                return self._json(401, {"error": "bad-key"})
            return self._json(200, public_config())
        if path == "/api/pairinfo":
            if not self._is_local_request():
                return self._json(403, {"error": "only from this PC"}, cors=False)
            return self._json(200, pair_info(), cors=False)
        if path == "/api/nearby":
            if not self._is_local_request():
                return self._json(403, {"error": "only from this PC"}, cors=False)
            fw = "ok" if LAN_SEEN.is_set() else winui.firewall_state()
            return self._json(200, {"phones": PAIRINGS.phones(), "devices": device_list(), "firewall": fw}, cors=False)
        if path.startswith("/api/"):
            return self._json(404, {"error": "not found"})
        if path == "/ca.crt":
            data = CERTS.ca_pem() if CERTS else None
            if not data:
                return self._send(404, b"HTTPS is not set up on this PC", "text/plain")
            return self._send(200, data, "application/x-x509-ca-cert", {
                "Content-Disposition": 'attachment; filename="TaskBridge-CA.crt"', "Cache-Control": "no-store"})
        if path in ("/phone", "/phone/"):
            return self._phone_page()
        if path == "/TaskBridge.apk":
            return self._apk()
        if path == "/manifest.webmanifest":
            return self._manifest(query)
        return self._static(path)

    def do_POST(self):
        path = urllib.parse.urlsplit(self.path).path
        try:
            raw = self._read_body()
        except ValueError:
            self.close_connection = True
            return self._json(413, {"error": "body too large or malformed"})
        if not path.startswith("/api/"):
            return self._send(404, b"not found", "text/plain")
        pairing = path.startswith("/api/pair/")     # a phone that has no pairing code yet
        if not pairing and not self._authed():
            return self._json(401, {"error": "bad-key"})
        try:
            body = json.loads(raw.decode("utf-8") or "{}")
        except (ValueError, UnicodeDecodeError):
            return self._json(400, {"error": "bad json"})
        if pairing:
            return self._pair(path, body if isinstance(body, dict) else {})
        if path == "/api/sync":
            if not isinstance(body, dict):
                return self._json(400, {"error": "bad request"})
            since = body.get("since") if isinstance(body.get("since"), int) else 0
            did, name = body.get("deviceId"), body.get("deviceName")
            device_seen(did, name)      # first, so that its number is known when others hear of its tasks
            did = did[:64] if isinstance(did, str) else ""
            res = STORE.sync(body.get("changes") or [], max(0, since), str(body.get("epoch") or ""), did,
                             "pc" if self._is_local_request() and not isinstance(name, str) else did)
            res["serverTime"] = int(time.time() * 1000)
            if BOARD.wish:
                res["wish"] = BOARD.wish
            return self._json(200, res)
        if path in ("/api/live", "/api/look", "/api/send", "/api/send/got"):
            return self._board(path, body if isinstance(body, dict) else {})
        if path == "/api/config":
            changed = {}
            for k, check in PUBLIC_CONFIG_FIELDS.items():
                if isinstance(body, dict) and k in body:
                    v = check(body[k])
                    if v is not None:
                        changed[k] = v
            with CFG_LOCK:
                CFG.update(changed)
            save_config()
            return self._json(200, public_config())
        if path == "/api/shutdown":
            if not self._is_local_request():
                return self._json(403, {"error": "only from this PC"}, cors=False)
            logging.info("Stop requested")
            threading.Timer(0.3, STOP.set).start()
            return self._json(200, {"ok": True}, cors=False)
        if path == "/api/nearby/answer":
            if not self._is_local_request():
                return self._json(403, {"error": "only from this PC"}, cors=False)
            p = PAIRINGS.answer(body.get("id"), body.get("accept") is True) if isinstance(body, dict) else None
            return self._json(200 if p else 404, p or {"error": "gone"}, cors=False)
        if path == "/api/firewall":
            if not self._is_local_request():
                return self._json(403, {"error": "only from this PC"}, cors=False)
            winui.allow_through_firewall()
            if DISCOVERY:
                DISCOVERY.announce_now()
            return self._json(200, {"firewall": winui.firewall_state()}, cors=False)
        if path == "/api/update":
            if not self._is_local_request():
                return self._json(403, {"error": "only from this PC"}, cors=False)
            return self._json(200, UPDATES.ask(body if isinstance(body, dict) else {}), cors=False)
        if path == "/api/test-brief":
            ok, info = send_ntfy("Task String test - your tasks for today",
                                 brief_text(STORE.snapshot(), dt.date.today().isoformat()), "sunrise")
            return self._json(200, {"ok": ok, "info": info})
        return self._json(404, {"error": "not found"})

    def _board(self, path, body):
        """The look of the wall, texts for a device, and waiting for news. "pc" is this PC (only asked from here)."""
        did = body.get("deviceId") if isinstance(body.get("deviceId"), str) else ""
        if path == "/api/look":
            ok = BOARD.set_look(body["look"]) if "look" in body else BOARD.set_wish(body.get("wish"))
            return self._json(200 if ok else 400, {"ok": ok})
        if path == "/api/send":
            name = host_label() if self._is_local_request() else body.get("deviceName")
            t = BOARD.send(body.get("to"), body.get("text"), did, name)
            return self._json(200 if t else 400, {"ok": bool(t)})
        if did == "pc" and not self._is_local_request():
            return self._json(403, {"error": "only from this PC"})
        if path == "/api/send/got":
            ids = body.get("ids")
            BOARD.drop(did, [i for i in ids if isinstance(i, str)] if isinstance(ids, list) else [])
            return self._json(200, {"ok": True})
        rev, wait = body.get("rev"), body.get("wait")
        wait = max(0, min(25, wait)) if isinstance(wait, (int, float)) and not isinstance(wait, bool) else 0
        device_seen(did if did != "pc" else None, body.get("deviceName"))
        if wait and isinstance(rev, int):
            BOARD.wait(rev, wait)
        res = BOARD.view(did)
        res.update(epoch=STORE.epoch, seq=STORE.seq, name=host_label(), ids=id_list(), devices=[dict(d, online=d["online"] or d["id"] == did) for d in device_list()])
        device_seen(did if did != "pc" else None, body.get("deviceName"))
        return self._json(200, res)

    def _pair(self, path, body):
        # The pairing code is handed out here, so never over plain http, and only to the home network.
        if not isinstance(self.connection, ssl.SSLSocket):
            return self._json(403, {"error": "https only"}, cors=False)
        ip = self.client_address[0]
        if not (_is_private_v4(ip) or ip.startswith("127.")):
            return self._json(403, {"error": "home network only"}, cors=False)
        if path == "/api/pair/request":
            r = PAIRINGS.request(body.get("device"), body.get("name"), body.get("commit"), ip)
            return self._json(200 if r else 429, r or {"error": "refused"}, cors=False)
        if path == "/api/pair/reveal":
            ok = PAIRINGS.reveal(body.get("id"), body.get("secret"), body.get("nonce"))
            return self._json(200 if ok else 403, {"ok": ok}, cors=False)
        if path == "/api/pair/poll":
            return self._json(200, PAIRINGS.poll(body.get("id"), body.get("secret"), body.get("want") is True), cors=False)
        return self._json(404, {"error": "not found"}, cors=False)

    # -- pages --
    def _static(self, path):
        rel = path.lstrip("/") or "index.html"
        root = os.path.realpath(WEB_DIR)
        full = os.path.realpath(os.path.join(root, rel))
        if not full.startswith(root + os.sep) or not os.path.isfile(full) or rel == "phone.html":
            return self._send(404, b"not found", "text/plain")
        with open(full, "rb") as f:
            data = f.read()
        headers = {"Cache-Control": "no-cache"}
        ext_ = os.path.splitext(full)[1].lower()
        if ext_ == ".html":
            headers["Content-Security-Policy"] = CSP
        if rel == "sw.js":
            headers["Service-Worker-Allowed"] = "/"
        return self._send(200, data, MIME.get(ext_, "application/octet-stream"), headers)

    def _phone_page(self):
        with open(os.path.join(WEB_DIR, "phone.html"), "r", encoding="utf-8") as f:
            html = f.read()
        https_on = bool(CERTS and CERTS.ca_pem() and HTTPS_SERVER)
        html = (html.replace("{{HTTPS_PORT}}", str(CFG["httpsPort"]))
                    .replace("{{HTTP_PORT}}", str(CFG["httpPort"]))
                    .replace("{{HTTPS_ON}}", "true" if https_on else "false")
                    .replace("{{PC_NAME}}", host_label())
                    .replace("{{APK}}", "true" if apk_path() else "false")
                    .replace("{{CA_FP}}", CERTS.ca_fingerprint() if https_on else ""))
        return self._send(200, html.encode("utf-8"), MIME[".html"],
                          {"Cache-Control": "no-store", "Content-Security-Policy": CSP})

    def _apk(self):
        p = apk_path()
        if not p:
            return self._send(404, b"The Android app is not included with this copy of Task String", "text/plain")
        with open(p, "rb") as f:
            data = f.read()
        return self._send(200, data, MIME[".apk"], {
            "Content-Disposition": 'attachment; filename="TaskBridge.apk"', "Cache-Control": "no-store"})

    def _manifest(self, query):
        m = {
            "name": "Task String",
            "short_name": "Task String",
            "description": "Your tasks on PC and phone, synced over your own Wi-Fi.",
            "id": "/",
            "start_url": "/",
            "scope": "/",
            "display": "standalone",
            "background_color": "#ECE7DD",
            "theme_color": "#8E2F2A",
            "icons": [
                {"src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png"},
                {"src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png"},
                {"src": "/icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
            ],
            "shortcuts": [{"name": "Add a task", "url": "/?add=1"}],
        }
        pair = (query.get("pair") or [""])[0]
        if pair and hmac.compare_digest(norm_key(pair), norm_key(CFG["syncKey"])):
            # Lets an iPhone home-screen app (which gets its own storage) start already paired.
            m["start_url"] = "/?pair=" + norm_key(pair)
        body = json.dumps(m).encode()
        return self._send(200, body, MIME[".webmanifest"], {"Cache-Control": "no-store"})


def pair_info():
    ips = local_ips()
    https_on = bool(CERTS and CERTS.ca_pem() and HTTPS_SERVER)
    key = CFG["syncKey"]
    fp = CERTS.ca_fingerprint() if https_on else ""

    def links(ip):
        out = {"ip": ip,
               "setupUrl": "http://%s:%d/phone#key=%s%s" % (ip, CFG["httpPort"], key, "&fp=" + fp if fp else ""),
               "appUrl": ("https://%s:%d/#pair=%s" % (ip, CFG["httpsPort"], key)) if https_on
               else ("http://%s:%d/#pair=%s" % (ip, CFG["httpPort"], key))}
        if fp:
            out["androidUrl"] = android_pair_link(ip, key, fp)
        return out

    return {"key": key, "name": host_label(), "https": https_on, "httpPort": CFG["httpPort"],
            "httpsPort": CFG["httpsPort"], "addresses": [links(ip) for ip in ips],
            "localName": host_label().lower() + ".local", "caFingerprint": fp,
            "apk": bool(apk_path()), "version": VERSION}


def android_pair_link(ip, key, fp):
    """Link that opens the TaskBridge Android app already paired (it pins the CA by fingerprint)."""
    q = urllib.parse.urlencode({"host": ip, "port": CFG["httpsPort"], "http": CFG["httpPort"],
                                "key": key, "fp": fp, "name": host_label()})
    return "taskbridge://pair?" + q


class HubServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != "nt"  # on Windows SO_REUSEADDR would allow two hubs on one port

    def handle_error(self, request, client_address):
        logging.debug("request error from %s", client_address, exc_info=True)


class HubTLSServer(HubServer):
    ssl_ctx = None

    def finish_request(self, request, client_address):
        # TLS handshake happens here, in the per-connection thread.
        try:
            request.settimeout(20)
            conn = self.ssl_ctx.wrap_socket(request, server_side=True)
        except (ssl.SSLError, OSError):
            return  # e.g. phone doesn't trust the certificate yet
        try:
            self.RequestHandlerClass(conn, client_address, self)
        finally:
            try:
                conn.close()
            except OSError:
                pass


# ---------------------------------------------------------------------------
# Start-up
# ---------------------------------------------------------------------------

LOCAL_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # never send local checks to a proxy


def hub_running(port, timeout=1.5):
    try:
        with LOCAL_OPENER.open("http://127.0.0.1:%d/api/ping" % port, timeout=timeout) as r:
            return json.loads(r.read().decode()).get("app") == "taskbridge"
    except Exception:
        return False


STOP_OK, STOP_FAILED, STOP_OTHER_COPY = 0, 1, 3  # exit codes of --stop (the Windows installer reads them)


def stop_hub(port, timeout=15):
    """Ask the hub running on this PC to exit, and wait until it has. Returns an exit code."""
    try:
        req = urllib.request.Request("http://127.0.0.1:%d/api/shutdown" % port, data=b"{}", method="POST",
                                     headers={"Content-Type": "application/json", "X-TaskBridge-Key": CFG["syncKey"]})
        LOCAL_OPENER.open(req, timeout=5).read()
    except urllib.error.HTTPError as e:
        if e.code in (401, 403, 404):
            # Another copy (e.g. the zip download) with its own data folder and pairing code.
            say("A different copy of Task String is running on port %d (it has another data folder), "
                "so it can't be stopped from here. Close it in Task Manager (pythonw.exe) or with its own "
                "uninstaller." % port)
            return STOP_OTHER_COPY
        say("Could not ask Task String to stop: %s" % e)
        return STOP_FAILED
    except Exception as e:
        say("Could not ask Task String to stop: %s" % e)
        return STOP_FAILED
    end = time.time() + timeout
    while time.time() < end:
        if not hub_running(port, timeout=0.5):
            say("Task String stopped.")
            return STOP_OK
        time.sleep(0.3)
    say("Task String did not stop in time.")
    return STOP_FAILED


UPDATES = None


def background_loop():
    known = None
    while True:
        try:
            ips = local_ips()
            if ips != known:    # started, woke up, or joined another network: be reachable there at once
                known = ips
                if CERTS and HTTPS_SERVER and CERTS.ensure(ips):
                    HTTPS_SERVER.ssl_ctx = CERTS.context()
                    logging.info("Network changed - HTTPS certificate updated for %s", ", ".join(ips))
                if DISCOVERY:
                    DISCOVERY.announce_now()
            maybe_digest()
            maybe_remind()
            if UPDATES:
                UPDATES.tick()
        except Exception:
            logging.exception("background task failed")
        time.sleep(10)


def setup_logging():
    fh = logging.handlers.RotatingFileHandler(os.path.join(DATA_DIR, "taskbridge.log"),
                                              maxBytes=512 * 1024, backupCount=2, encoding="utf-8")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", handlers=[fh])


def print_banner():
    info = pair_info()
    say("")
    say("  Task String hub is running  (v%s)" % VERSION)
    say("  -------------------------------------------------------------")
    say("  On this PC:        %s" % local_url())
    for a in info["addresses"][:3]:
        say("  Phone setup page:  %s" % a["setupUrl"].split("#")[0])
    if info["https"] and info["addresses"]:
        say("  Phone app (HTTPS): https://%s:%d/" % (info["addresses"][0]["ip"], info["httpsPort"]))
    if not info["addresses"]:
        say("  (No Wi-Fi/LAN address found - connect to a network to sync your phone.)")
    say("  Pairing code:      %s  (only needed to connect by hand)" % info["key"])
    say("  Data folder:       %s" % DATA_DIR)
    say("  -------------------------------------------------------------")
    say("  Android phone: open the Task String app on the same Wi-Fi. It finds this PC by itself.")
    say("  iPhone: open the app on this PC -> Settings -> Connect a phone -> scan the QR code.")
    say("  Keep this running (the installer can start it automatically at sign-in).")
    say("")


def spawn_background_hub():
    exe = sys.executable
    if os.name == "nt":
        w = os.path.join(os.path.dirname(exe), "pythonw.exe")
        if os.path.isfile(w):
            exe = w
    args = [exe, os.path.abspath(__file__), "--no-open"]
    kw = _detach_kwargs()
    if os.name == "nt":
        kw["creationflags"] |= 0x01000000  # CREATE_BREAKAWAY_FROM_JOB (survive the Task Scheduler job)
    for attempt in (kw, _detach_kwargs()):
        try:
            subprocess.Popen(args, cwd=APP_DIR, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                             stderr=subprocess.DEVNULL, close_fds=True, **attempt)
            return True
        except OSError:
            continue
    return False


def main():
    global UPDATES, DATA_DIR, STORE, BOARD, CERTS, HTTPS_SERVER, TRAY, DISCOVERY
    ap = argparse.ArgumentParser(description="Task String hub")
    ap.add_argument("--open", action="store_true", help="open the dashboard now")
    ap.add_argument("--no-open", action="store_true", help="never open the dashboard from this run")
    ap.add_argument("--detach", action="store_true", help="run the hub in the background and exit")
    ap.add_argument("--info", action="store_true", help="print addresses and pairing code")
    ap.add_argument("--new-key", action="store_true", help="create a new pairing code")
    ap.add_argument("--stop", action="store_true", help="stop the running hub")
    ap.add_argument("--restore", metavar="FILE", help="restore tasks from a backup file (stop the hub first)")
    ap.add_argument("--version", action="version", version="Task String " + VERSION)
    args = ap.parse_args()

    DATA_DIR = pick_data_dir()
    setup_logging()
    load_config()

    if args.new_key:
        CFG["syncKey"] = new_key()
        save_config()
        say("New pairing code: %s  (restart the hub, then pair your devices again)" % CFG["syncKey"])
        return

    port = CFG["httpPort"]
    running = hub_running(port)

    if args.stop:
        if not running:
            say("Task String is not running.")
            return
        sys.exit(stop_hub(port))

    if args.restore:
        if running:
            say("Task String is running. Stop it first (Windows: Task Manager -> end 'pythonw.exe'; "
                "Mac/Linux: pkill -f hub/server.py), then try again.")
            sys.exit(1)
        try:
            n = restore_backup(args.restore, os.path.join(DATA_DIR, "tasks.json"))
        except ValueError as e:
            say(str(e))
            sys.exit(1)
        say("Restored %d tasks from %s. Start Task String again; devices will merge in anything newer." % (n, args.restore))
        return

    if args.info:
        CERTS = Certs(os.path.join(DATA_DIR, "certs"))
        HTTPS_SERVER = True if CERTS.ca_pem() else None
        print_banner()
        if not running:
            say("  (The hub is NOT running right now - start it with: python hub/server.py)")
        return

    if running or args.detach:
        if not running:
            spawn_background_hub()
            for _ in range(60):
                time.sleep(0.5)
                if hub_running(port, 1):
                    break
            else:
                say("The hub did not start - see %s" % os.path.join(DATA_DIR, "taskbridge.log"))
                sys.exit(1)
        if not args.no_open:
            open_per_policy(force=args.open)
        if running and not args.detach:
            say("Task String is already running: %s" % local_url())
        return

    STORE = Store(os.path.join(DATA_DIR, "tasks.json"))
    BOARD = Board()
    UPDATES = updates.Updates(APP_DIR, DATA_DIR, VERSION)
    DEVICES.update({k: v for k, v in (read_json(state_path(), {}).get("devices") or {}).items()
                    if isinstance(v, dict) and isinstance(v.get("lastSeen"), int) and isinstance(v.get("name"), str)})
    IDS.update(read_json(state_path(), {}).get("ids") or {})
    give_id("pc", host_label())
    for k, v in list(DEVICES.items()):
        give_id(k, v["name"])

    try:
        http = HubServer(("0.0.0.0", port), Handler)
    except OSError as e:
        say("Can't use port %d (%s). Is another program using it? Change httpPort in %s" % (port, e, config_path()))
        logging.error("bind failed on %d: %s", port, e)
        sys.exit(1)
    threading.Thread(target=http.serve_forever, daemon=True, name="http").start()

    CERTS = Certs(os.path.join(DATA_DIR, "certs"))
    try:
        CERTS.ensure(local_ips())
        tls = HubTLSServer(("0.0.0.0", CFG["httpsPort"]), Handler)
        tls.ssl_ctx = CERTS.context()
        HTTPS_SERVER = tls
        threading.Thread(target=tls.serve_forever, daemon=True, name="https").start()
    except Exception as e:
        logging.exception("HTTPS disabled")
        say("Note: secure (HTTPS) mode for the phone is off: %s" % e)

    if os.name == "nt":
        tray = winui.Tray(os.path.join(WEB_DIR, "icons", "taskbridge.ico"), "Task String", [
            ("Open Task String", open_dashboard), ("Quit Task String", STOP.set)])
        TRAY = tray if tray.start() else None
    if HTTPS_SERVER and CFG.get("discoveryPort"):
        try:
            d = nearby.Discovery(CFG["discoveryPort"], hub_card, local_ips)
            d.start()
            DISCOVERY = d
        except OSError as e:
            logging.warning("Phones can't find this PC by themselves (UDP port %s: %s)", CFG["discoveryPort"], e)

    threading.Thread(target=background_loop, daemon=True, name="background").start()
    logging.info("Hub started on %d/%s, data in %s", port, CFG["httpsPort"], DATA_DIR)
    print_banner()

    if UPDATES.was_open:
        open_dashboard()
    elif args.open:
        open_per_policy(force=True)
    elif not args.no_open:
        open_per_policy()

    try:
        while not STOP.wait(3600):
            pass
        say("Task String stopped.")
    except KeyboardInterrupt:
        say("Stopping Task String.")
    if TRAY:
        TRAY.close()        # otherwise a dead icon stays next to the clock until the mouse touches it
        time.sleep(0.3)
    logging.info("Hub stopped")


if __name__ == "__main__":
    main()
