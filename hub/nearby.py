"""
Finds phones on the same network and pairs them without typing anything.

Discovery (UDP, port 8767). Nothing secret is ever sent here.
  phone -> broadcast   {"tb":1,"t":"who","id":<phone id>,"name":"Pixel 8"}
  hub   -> that phone  {"tb":1,"t":"hub","id":...,"name":...,"http":8765,"https":8766,"fp":<CA SHA-256>,"v":...}
  hub   -> broadcast   the same "hub" message now and then, so a phone sees the PC even when a firewall
                       on the PC drops what the phone sends.

Pairing (over HTTPS only). Both people press Connect, in any order, and the pairing code then goes to the
phone by itself. Both screens show the same 4-digit number. The phone commits to its random value before
it sees the hub's, so somebody sitting in between can't steer the two numbers to match (1 in 10,000).
  POST /api/pair/request {device, name, commit}      -> {id, secret, nonce}
  POST /api/pair/reveal  {id, secret, nonce}         -> {ok}
  POST /api/pair/poll    {id, secret, want}          -> {state[, key]}
"""

import hashlib
import hmac
import json
import logging
import re
import secrets
import socket
import threading
import time

PORT = 8767
POLL_TIMEOUT = 15        # a phone that stops asking for this long is gone
MAX_PENDING = 8
QUIET_AFTER_NO = 600     # after "Not now": no new notification for this long, unless the phone's owner taps Connect

HEX64 = re.compile(r"[0-9a-f]{64}")
HEX32 = re.compile(r"[0-9a-f]{32}")


def hub_id(fp):
    """Public name of this hub: the start of its CA fingerprint (stays the same when the address changes)."""
    return (fp or "")[:16]


def commitment(nonce, fp, device):
    return hashlib.sha256(("tb-commit|%s|%s|%s" % (nonce, fp, device)).encode("utf-8")).hexdigest()


def match_number(fp, phone_nonce, hub_nonce, device):
    d = hashlib.sha256(("tb-number|%s|%s|%s|%s" % (fp, phone_nonce, hub_nonce, device)).encode("utf-8")).digest()
    return "%04d" % (int.from_bytes(d[:8], "big") % 10000)


def clean_name(v, default="Phone"):
    v = "".join(ch for ch in v if ch.isprintable()) if isinstance(v, str) else ""
    return " ".join(v.split())[:40] or default


class Pairings:
    """Phones that are asking to be paired right now."""

    def __init__(self, get_fp, get_key, on_event=None):
        self.get_fp, self.get_key = get_fp, get_key
        self.on_event = on_event or (lambda event, phone: None)
        self.lock = threading.Lock()
        self.items = {}
        self.quiet = {}      # device id -> time until which it stays silent
        self.starts = {}     # ip -> times of recent requests

    def _prune(self):
        now = time.time()
        for k in [k for k, p in self.items.items() if now - p["polled"] > POLL_TIMEOUT]:
            del self.items[k]
        for k in [k for k, t in self.quiet.items() if t < now]:
            del self.quiet[k]
        for k in [k for k, ts in self.starts.items() if ts[-1] < now - 60]:
            del self.starts[k]

    def request(self, device, name, commit, ip):
        """A phone found this PC. Returns the answer for it, or None if the request is refused."""
        if not (isinstance(device, str) and re.fullmatch(r"[A-Za-z0-9-]{8,64}", device)
                and isinstance(commit, str) and HEX64.fullmatch(commit)):
            return None
        with self.lock:
            self._prune()
            now = time.time()
            recent = [t for t in self.starts.get(ip, []) if t > now - 60]
            if len(recent) >= 20:
                return None
            self.starts[ip] = recent + [now]
            for k in [k for k, p in self.items.items() if p["device"] == device]:
                del self.items[k]    # the same phone starting over
            if len(self.items) >= MAX_PENDING:
                return None
            pid = secrets.token_hex(8)
            self.items[pid] = {"id": pid, "secret": secrets.token_hex(16), "device": device, "name": clean_name(name),
                               "commit": commit, "nonce": secrets.token_hex(16), "code": None, "want": False,
                               "ok": None, "done": False, "polled": now}
            p = self.items[pid]
            return {"id": pid, "secret": p["secret"], "nonce": p["nonce"]}

    def _get(self, pid, secret):
        p = self.items.get(pid) if isinstance(pid, str) else None
        if p and isinstance(secret, str) and hmac.compare_digest(p["secret"].encode(), secret.encode("utf-8", "replace")):
            return p
        return None

    def reveal(self, pid, secret, nonce):
        with self.lock:
            self._prune()
            p = self._get(pid, secret)
            if not p or p["code"] or not isinstance(nonce, str) or not HEX32.fullmatch(nonce):
                return False
            fp = self.get_fp()
            if not hmac.compare_digest(commitment(nonce, fp, p["device"]), p["commit"]):
                del self.items[pid]
                return False
            p["code"] = match_number(fp, nonce, p["nonce"], p["device"])
            p["polled"] = time.time()
            tell = p["device"] not in self.quiet
            if tell:
                self.quiet[p["device"]] = time.time() + 120   # re-opening the app shouldn't notify each time
            view = self._view(p)
        if tell:
            self.on_event("available", view)
        return True

    def poll(self, pid, secret, want):
        """Called by the phone every second or two. want = its owner pressed Connect."""
        event = None
        with self.lock:
            self._prune()
            p = self._get(pid, secret)
            if not p or not p["code"]:
                return {"state": "gone"}
            p["polled"] = time.time()
            if want and not p["want"]:
                p["want"] = True
                if not p["ok"]:
                    event = "waiting"
            if p["ok"] is False:
                return {"state": "declined"}
            if p["ok"] and p["want"]:
                out = {"state": "connected", "key": self.get_key()}
                if not p["done"]:
                    p["done"] = True
                    event = "connected"
            else:
                out = {"state": "approved" if p["ok"] else "waiting" if p["want"] else "available"}
            view = self._view(p)
        if event:
            self.on_event(event, view)
        return out

    def answer(self, pid, accept):
        """The person at the PC pressed Connect (True) or Not now (False)."""
        with self.lock:
            self._prune()
            p = self.items.get(pid) if isinstance(pid, str) else None
            if not p or not p["code"] or p["done"]:
                return None
            p["ok"] = bool(accept)
            if not accept:
                self.quiet[p["device"]] = time.time() + QUIET_AFTER_NO
            return self._view(p)

    @staticmethod
    def _view(p):
        state = "connected" if p["done"] else "declined" if p["ok"] is False else "approved" if p["ok"] \
            else "waiting" if p["want"] else "available"
        return {"id": p["id"], "device": p["device"], "name": p["name"], "code": p["code"], "state": state}

    def phones(self):
        with self.lock:
            self._prune()
            return [self._view(p) for p in self.items.values() if p["code"] and p["ok"] is not False]


class Discovery:
    """Answers phones that look for a PC, and announces this PC now and then."""

    def __init__(self, port, info, ips):
        self.port, self.info, self.ips = port, info, ips
        self.sock = None
        self.stop = threading.Event()
        self.soon = threading.Event()

    def start(self):
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        s.bind(("0.0.0.0", self.port))
        self.sock = s
        threading.Thread(target=self._listen, daemon=True, name="discovery").start()
        threading.Thread(target=self._announce, daemon=True, name="announce").start()

    def close(self):
        self.stop.set()
        self.soon.set()
        if self.sock:
            self.sock.close()

    def message(self):
        return json.dumps(dict(self.info(), tb=1, t="hub"), separators=(",", ":")).encode("utf-8")

    def _listen(self):
        while not self.stop.is_set():
            try:
                data, addr = self.sock.recvfrom(2048)
                m = json.loads(data.decode("utf-8"))
                if isinstance(m, dict) and m.get("tb") == 1 and m.get("t") == "who":
                    self.sock.sendto(self.message(), addr)
            except ValueError:
                continue
            except OSError:
                # Windows reports "connection reset" here when a phone has already gone; carry on.
                if self.stop.wait(0.2):
                    return

    def announce_now(self):
        self.soon.set()

    def broadcast(self):
        msg = self.message()
        for ip in self.ips():
            for target in ("255.255.255.255", ip.rsplit(".", 1)[0] + ".255"):
                try:
                    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
                        s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
                        s.bind((ip, 0))      # send out of this network card
                        s.sendto(msg, (target, self.port))
                except OSError:
                    pass

    def _announce(self):
        while not self.stop.is_set():
            self.soon.clear()
            try:
                self.broadcast()
            except Exception:
                logging.exception("announce failed")
            self.soon.wait(5)
