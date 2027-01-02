"""Asks both hubs the same questions and compares the answers: hub/server.py, and the one inside the Mac app.
Run from the project folder:  python3 tests/hubs.py   (needs the .NET SDK; builds desktop/Mac first)"""
import contextlib
import hashlib
import json
import os
import re
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEY = "TEST-TEST-TEST"
good = bad = 0


def same(a, b, what):
    global good, bad
    if a == b:
        good += 1
    else:
        bad += 1
        a, b = str(a), str(b)
        n = next((i for i, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
        print("  FAIL %s\n       server.py …%s\n       Mac app   …%s" % (what, a[max(0, n - 60):n + 90], b[max(0, n - 60):n + 90]))


def free_port(kind=socket.SOCK_STREAM):
    with socket.socket(socket.AF_INET, kind) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Hub:
    def __init__(self, name, command, base):
        self.name, self.command = name, command
        self.dir = os.path.join(base, name)
        os.makedirs(self.dir, exist_ok=True)
        self.http, self.https, self.udp = free_port(), free_port(), free_port(socket.SOCK_DGRAM)
        with open(os.path.join(self.dir, "config.json"), "w") as f:
            json.dump({"httpPort": self.http, "httpsPort": self.https, "discoveryPort": self.udp, "syncKey": KEY,
                       "openOnSignIn": "never", "digestEnabled": False, "mine": [1, "kept"]}, f)
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        self.start()

    def start(self):
        self.p = subprocess.Popen(self.command, env=dict(os.environ, TASKBRIDGE_DATA=self.dir), stdout=subprocess.DEVNULL)
        for _ in range(150):
            with contextlib.suppress(OSError):
                if json.loads(self.ask("GET", "/api/ping")[2])["hub"]["fp"]:
                    return
            time.sleep(0.2)
        raise SystemExit(self.name + " did not start; see " + self.dir)

    def ask(self, how, path, body=None, key=KEY, raw=None, headers=None, tls=None):
        data = raw if raw is not None else None if body is None else json.dumps(body).encode()
        at = "https://127.0.0.1:%d" % self.https if tls else "http://127.0.0.1:%d" % self.http
        q = urllib.request.Request(at + path, data=data, method=how)
        if key:
            q.add_header("X-TaskBridge-Key", key)
        for k, v in (headers or {}).items():
            q.add_header(k, v)
        opener = self.opener if not tls else urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=tls))
        try:
            with opener.open(q, timeout=10) as r:
                return r.status, dict(r.headers), r.read()
        except urllib.error.HTTPError as e:
            return e.code, dict(e.headers), e.read()

    def plain(self, v):
        """The answer without what must differ: ports, times, random ids and each hub's own certificate."""
        t = json.dumps(v, sort_keys=True, ensure_ascii=False) if not isinstance(v, str) else v
        for p, n in ((self.http, "HTTP"), (self.https, "HTTPS")):
            t = re.sub(r"\b%d\b" % p, n, t)
        t = re.sub(r"\b[0-9a-f]{64}\b", "FP", t)
        t = re.sub(r"\b[0-9a-f]{32}\b", "R32", t)
        t = re.sub(r"\b[0-9a-f]{16}\b", "R16", t)
        t = re.sub(r'("firewall": )"\w+"', r'\1"F"', t)      # only Windows has one to open
        t = re.sub(r'("code": )"\d{4}"', r'\1"C"', t)
        # devices seen in the same second, or with the same name, may stand in either order
        t = re.sub(r'("(?:devices|ids)": \[)(\{[^\]]*\})\]', lambda m: m[1] + ", ".join(sorted(re.findall(r"\{[^}]*\}", m[2]))) + "]", t)
        return re.sub(r'("(?:serverTime|lastSeen|at)": )\d+', r"\1T", t)

    def stop(self):
        with contextlib.suppress(Exception):
            self.ask("POST", "/api/shutdown", {})
        try:
            self.p.wait(10)
        except subprocess.TimeoutExpired:
            self.p.kill()


def compare(hubs, how, path, body=None, skip_body=False, **kw):
    got = []
    for h in hubs:
        code, head, data = h.ask(how, path, body, **kw)
        keep = {k: v for k, v in head.items() if k.lower() not in ("date", "server", "connection", "content-length", "transfer-encoding") and not (code == 204 and k.lower() == "content-type")}
        try:
            data = h.plain(json.loads(data))
        except ValueError:
            data = h.plain(data.decode("utf-8", "replace")) if len(data) < 9000 else hashlib.sha256(data).hexdigest()
        got.append((code, sorted((k.lower(), v) for k, v in keep.items()), "" if skip_body else data))
    same(got[0], got[1], "%s %s %s" % (how, path, json.dumps(body, ensure_ascii=False)[:120] if body is not None else ""))


def task(i, at, **kw):
    return dict({"id": i, "title": "T " + i, "updatedAt": at, "createdAt": 1, "device": "d1", "status": "todo", "priority": "normal", "deleted": False}, **kw)


def pair(h, steps):
    """A phone connects, the way the Android app does it. Returns what it was told."""
    ca = h.ask("GET", "/ca.crt")[2].decode()
    tls = ssl.create_default_context(cadata=ca)       # also checks that the certificate is right for this address
    ask = lambda path, body: (lambda r: (r[0], json.loads(r[2])))(h.ask("POST", path, body, key=None, tls=tls))
    fp = json.loads(h.ask("GET", "/api/ping")[2])["hub"]["fp"]
    same(hashlib.sha256(ssl.PEM_cert_to_DER_cert(ca)).hexdigest(), fp, h.name + ": the fingerprint is the certificate's")
    device, nonce, out = "phone-0001", "ab" * 16, []
    commit = hashlib.sha256(("tb-commit|%s|%s|%s" % (nonce, fp, device)).encode()).hexdigest()
    if steps == "wrong":
        commit = "0" * 64
    code, r = ask("/api/pair/request", {"device": device, "name": "Pixel\u202e \n 8 ", "commit": commit})
    out.append((code, sorted(r)))
    who = {"id": r["id"], "secret": r["secret"]}
    out.append(ask("/api/pair/poll", dict(who, want=False)))
    out.append(ask("/api/pair/reveal", dict(who, nonce=nonce)))
    if steps == "wrong":
        return out
    number = "%04d" % (int.from_bytes(hashlib.sha256(("tb-number|%s|%s|%s|%s" % (fp, nonce, r["nonce"], device)).encode()).digest()[:8], "big") % 10000)
    near = json.loads(h.ask("GET", "/api/nearby")[2])["phones"]
    same([(p["code"], p["name"], p["state"]) for p in near], [(number, "Pixel 8", "available")], h.name + ": both show the same number")
    out.append(ask("/api/pair/poll", dict(who, want=True)))
    out.append(h.ask("POST", "/api/nearby/answer", {"id": r["id"], "accept": steps == "yes"})[0])
    out.append(ask("/api/pair/poll", dict(who, want=True)))
    out.append(ask("/api/pair/poll", {"id": r["id"], "secret": "x", "want": True}))
    out.append(h.ask("POST", "/api/nearby/answer", {"id": r["id"], "accept": True})[0] if steps == "yes" else None)
    return out


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    with open(os.path.join(ROOT, "hub", "server.py"), encoding="utf-8") as f:
        version = re.search(r'^VERSION = "(.+)"', f.read(), re.M).group(1)
    subprocess.run(["dotnet", "build", os.path.join(ROOT, "desktop", "Mac"), "-v", "q", "-nologo", "-clp:ErrorsOnly"], check=True)
    dll = os.path.join(ROOT, "desktop", "Mac", "bin", "Debug", "net10.0", "TaskString.dll")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as base:
        two = [Hub("server.py", [sys.executable, os.path.join(ROOT, "hub", "server.py"), "--no-open"], base), Hub("mac", ["dotnet", dll, "--hub-only"], base)]
        try:
            same(version, json.loads(two[1].ask("GET", "/api/ping")[2])["version"], "the version")
            ask = lambda *a, **k: compare(two, *a, **k)
            for path in ("/", "/index.html", "/app.js", "/style.css", "/sw.js", "/icons/icon-192.png", "/icons/icon.svg", "/phone", "/phone/", "/phone.html", "/nothing", "/api/nothing", "/../hub/server.py",
                         "/%2e%2e/hub/server.py", "/..%5chub%5cserver.py", "/manifest.webmanifest", "/manifest.webmanifest?pair=test-test-test", "/manifest.webmanifest?pair=no", "/TaskBridge.apk",
                         "/api/ping", "/api/config", "/api/pairinfo", "/api/nearby"):
                ask("GET", path)
            ask("GET", "/ca.crt", skip_body=True)
            ask("HEAD", "/")
            ask("OPTIONS", "/api/sync"); ask("OPTIONS", "/x")
            for path in ("/api/ping", "/api/config"):
                ask("GET", path, key="WRONG-WRONG-WRNG"); ask("GET", path, key=None)
            for host in ("evil.example", "192.168.1.5:80", "localhost:1", "[::1]:5"):
                ask("GET", "/api/pairinfo", headers={"Host": host}); ask("POST", "/api/shutdown" if host[0] in "e1" else "/api/nearby/answer", {}, headers={"Host": host})
            # the tasks: what wins, what comes back, what is cleaned
            s = lambda *c, since=0, epoch="", **k: ask("POST", "/api/sync", dict({"changes": list(c), "since": since, "epoch": epoch}, **k))
            s(task("a", 1000)); s(task("a", 900, title="old")); s(task("a", 1000, device="d0", title="tie lost")); s(task("a", 1000, device="e", title="tie won"), since=1)
            s(since=1); s(since=2); s(since=2, epoch="other"); s(since=-5); s(since=1.5); s(since="1"); s(since=True)
            s(task("b", 5, title="é" * 600, notes="🙂" * 5100, due="2026-12-24", time="10:30", repeat="w135", priority="high", status="doing", startedAt=5.7, doneAt=-1))
            s(task("c", 5, due="24.12.2026", time="9:30", repeat="0d", priority=1, status="x", startedAt=True, doneAt="5", createdAt=0, deleted="yes", device=5, extra=1))
            for r in ("w0123456", "99d", "100d", "1m31", "1m32", "2y", "1m0", "w7", "w", "1w2"):
                s(task("r" + r, 7, repeat=r, due="2026-01-01\n"))
            for m in (1, 90, 1440, 1441, 0, -5, 7.9, "30", True, None):
                s(task("m%s" % m, 7, mins=m))
            s(task("k", 5, mins=45)); s(task("k", 6)); s(task("k", 7, mins=None))      # one that leaves it out does not take it away
            s("x", None, 5, [], {"id": ""}, {"id": "x" * 65, "updatedAt": 1}, {"id": "n"}, {"id": "n", "updatedAt": "1"}, {"id": "n", "updatedAt": 1e15}, {"id": "n", "updatedAt": True})
            s(task("a", 2000, deleted=True), deviceId="ph1", deviceName="  My\tphone  ")
            s(task("p1", 5, device="ph1"), task("p2", 5, device="else"), task("p3", 5, by="ph7"), task("p4", 5, by=5), deviceId="ph1", deviceName="Phone")
            s(task("p1", 9, device="ph2"), dict(task("p2", 9), by="ph2"), task("p1~20270101", 5, device="ph2"), task("q", 5, device="ph2"), deviceId="ph2", deviceName="Tablet")
            s(task("o1", 5, device="page"), deviceId="page"); s(task("o2", 5, device="far"), deviceId="far", deviceName=5); s(deviceId="x" * 65, deviceName="Long")
            for raw in (b"", b"{", b"[]", b"5", b"null", b"\xff", b'{"changes":5}', b'{"changes":{}}'):
                ask("POST", "/api/sync", raw=raw)
            ask("POST", "/api/sync", {}, key=None); ask("POST", "/other", {})
            # settings
            for c in ({"openOnSignIn": "always"}, {"openOnSignIn": "x"}, {"openAs": "page"}, {"openAs": 1}, {"digestTime": "23:59"}, {"digestTime": "24:00"}, {"digestTime": "8:00"}, {"ntfyUrl": "  https://ntfy.sh/abc  "},
                      {"ntfyUrl": "ftp://x"}, {"ntfyUrl": "http://a b"}, {"ntfyUrl": ""}, {"remindTimedTasks": False, "syncKey": "X", "httpPort": 1}, {"appWindow": False}, {}):
                ask("POST", "/api/config", c)
            ask("POST", "/api/test-brief", {})
            ask("POST", "/api/update", {}, headers={"Host": "192.168.1.5"})
            same(*[json.loads(h.ask("POST", "/api/update", {})[2])["state"] for h in two], "a copy that cannot replace itself does not look")
            # the board
            look = {"name": "Night" * 20, "colors": ["#0a0b0c", "111111", "222222", "333333", "444444", "abcdef"], "kit": {"corner": 99, "font": "Serif", "bad key": "x", "n": 5, "card": "two words"}}
            for b in ({"look": look}, {"look": dict(look, colors=look["colors"][:5])}, {"look": dict(look, colors=["red"] * 6)}, {"look": None}, {"wish": "Peony"}, {"wish": ""}, {"wish": "x" * 41}, {}):
                ask("POST", "/api/look", b)
            s()
            for b in ({"to": "pc", "text": "  hi https://a.example  "}, {"to": "ph1", "text": "x" * 5100, "deviceId": "ph2", "deviceName": "B"}, {"to": "pc", "text": "  "}, {"to": "", "text": "x"}, {"text": "x"}, {"to": 5, "text": "x"}):
                ask("POST", "/api/send", b)
            for d in ("pc", "ph1", "ph9", 5):
                ask("POST", "/api/live", {"deviceId": d, "rev": -1, "wait": 0, "deviceName": "N"})
            ask("POST", "/api/live", {"deviceId": "pc"}, headers={"Host": "192.168.1.5"})
            ask("POST", "/api/send/got", {"deviceId": "pc", "ids": [5, "no"]}); ask("POST", "/api/send/got", {"deviceId": "pc"})
            for h in two:
                live = json.loads(h.ask("POST", "/api/live", {"deviceId": "pc"})[2])
                h.ask("POST", "/api/send/got", {"deviceId": "pc", "ids": [live["texts"][0]["id"]]})
                rev = json.loads(h.ask("POST", "/api/live", {"deviceId": "pc"})[2])["rev"]
                # somebody waits, and hears of a change at once
                threading.Timer(0.4, lambda h=h: h.ask("POST", "/api/sync", {"changes": [task("live", 1)]})).start()
                t = time.time()
                n = json.loads(h.ask("POST", "/api/live", {"deviceId": "pc", "rev": rev, "wait": 8})[2])
                same((n["rev"] > rev, 0.3 < time.time() - t < 2, n["texts"]), (True, True, []), h.name + ": a change is told at once")
                t = time.time()
                h.ask("POST", "/api/live", {"deviceId": "pc", "rev": n["rev"], "wait": 1})
                same(0.9 < time.time() - t < 2, True, h.name + ": and otherwise it waits")
            # phones
            for p in ("/api/pair/request", "/api/pair/reveal", "/api/pair/poll"):
                ask("POST", p, {}, key=None)
            for way in ("wrong", "no", "yes"):
                a, b = (pair(h, way) for h in two)
                same(a, b, "a phone connects: " + way)
            for h in two:       # found by itself
                with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as u:
                    u.settimeout(3)
                    u.sendto(b"nonsense", ("127.0.0.1", h.udp)); u.sendto(b'{"tb":1,"t":"who","id":"x"}', ("127.0.0.1", h.udp))
                    h.found = h.plain(json.loads(u.recv(2048)))
            same(two[0].found, two[1].found, "a phone finds the computer")
            too_big = [h.ask("POST", "/api/sync", raw=b" " * (5 * 1024 * 1024 - 10) + b"{}")[0] for h in two]
            same(too_big[0], too_big[1], "a large but allowed body")
            # started again, on each other's files: nothing is lost and no phone has to connect again
            for h in two:
                h.before = (h.plain(json.loads(h.ask("POST", "/api/sync", {})[2])), json.loads(h.ask("GET", "/api/ping")[2])["hub"]["fp"])
                h.stop()
            two[0].command, two[1].command = two[1].command, two[0].command
            for h in two:
                h.start()
                same(h.before, (h.plain(json.loads(h.ask("POST", "/api/sync", {})[2])), json.loads(h.ask("GET", "/api/ping")[2])["hub"]["fp"]), "the other one goes on with the files of " + h.name)
                same(json.load(open(os.path.join(h.dir, "config.json")))["mine"], [1, "kept"], "and keeps settings it does not know")
                pair(h, "yes")
            for _ in range(21):
                codes = [h.ask("POST", "/api/sync", {}, key="BAD")[0] for h in two]
            same(codes, [401, 401], "guessing")
            same(*[h.ask("POST", "/api/sync", {})[0] for h in two], "after much guessing even the right code waits")
        finally:
            for h in two:
                h.stop()
                if h.p.poll() is None:
                    h.p.kill()
    print("All %d checks passed" % good if not bad else "%d of %d failed" % (bad, good + bad))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
