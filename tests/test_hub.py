"""Hub tests. Run from the project folder:  python -m unittest discover -s tests -v"""
import http.client
import json
import os
import re
import socket
import sys
import tempfile
import threading
import time
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "hub"))
import nearby as N  # noqa: E402
import server as S  # noqa: E402
import winui as W  # noqa: E402


def task(tid, title, updated, device="dev-a", **kw):
    t = {"id": tid, "title": title, "updatedAt": updated, "createdAt": 1, "device": device,
         "status": "todo", "priority": "normal", "deleted": False}
    t.update(kw)
    return t


class HubTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        S.DATA_DIR = cls.tmp.name
        S.load_config()
        S.STORE = S.Store(os.path.join(cls.tmp.name, "tasks.json"))
        S.BOARD = S.Board()
        cls.httpd = S.HubServer(("127.0.0.1", 0), S.Handler)
        cls.port = cls.httpd.server_address[1]
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()
        cls.key = S.CFG["syncKey"]

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.tmp.cleanup()

    def setUp(self):
        S.LIMITER.fails.clear()

    def req(self, method, path, body=None, key=None, host=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        headers = {"Content-Type": "application/json"}
        if key is not None:
            headers["X-TaskBridge-Key"] = key
        if host:
            headers["Host"] = host
        c.request(method, path, body=json.dumps(body) if body is not None else None, headers=headers)
        r = c.getresponse()
        data = r.read()
        c.close()
        try:
            return r.status, json.loads(data.decode()), r
        except ValueError:
            return r.status, data, r

    def sync(self, changes=(), since=0, epoch="", key=None):
        return self.req("POST", "/api/sync", {"changes": list(changes), "since": since, "epoch": epoch},
                        key=self.key if key is None else key)

    # ------------------------------------------------------------------
    def test_ping_and_auth(self):
        st, body, _ = self.req("GET", "/api/ping")
        self.assertEqual((st, body["app"], body["paired"]), (200, "taskbridge", False))
        st, body, _ = self.req("GET", "/api/ping", key=self.key.replace("-", "").lower())
        self.assertTrue(body["paired"], "key check ignores case and dashes")
        st, body, _ = self.sync(key="WRONG-KEY0-0000")
        self.assertEqual(st, 401)

    def test_last_writer_wins_and_incremental(self):
        st, a, _ = self.sync([task("t1", "v1", 1000)])
        self.assertEqual(st, 200)
        seq_after_v1 = a["seq"]
        # an older edit from another device loses, and the hub hands back the winning copy
        st, b, _ = self.sync([task("t1", "old", 900, device="dev-b")], since=seq_after_v1)
        self.assertEqual([t["title"] for t in b["tasks"]], ["v1"])
        self.assertEqual(b["seq"], seq_after_v1)
        # a newer edit wins
        st, c, _ = self.sync([task("t1", "v2", 2000, device="dev-b")], since=seq_after_v1)
        self.assertEqual(c["seq"], seq_after_v1 + 1)
        # incremental pull only returns what changed since
        st, d, _ = self.sync(since=c["seq"])
        self.assertEqual(d["tasks"], [])
        st, e, _ = self.sync(since=seq_after_v1)
        self.assertEqual([t["title"] for t in e["tasks"]], ["v2"])
        self.assertNotIn("_seq", e["tasks"][0])

    def test_every_device_has_a_number_and_its_tasks(self):
        s = lambda did, name, *c: self.req("POST", "/api/sync", dict({"deviceId": did, "changes": list(c)}, **({"deviceName": name} if name else {})), key=self.key)[1]
        by = lambda: {t["id"]: t["by"] for t in s("ask", "")["tasks"]}
        before = dict(S.DEVICES)
        self.addCleanup(lambda: (S.DEVICES.clear(), S.DEVICES.update(before)))
        for i in range(30):
            s("many-%d" % i, "Pixel 7a")
        s("num-a", "Pixel 7a", task("n1", "phone", 5, device="num-a"), task("n9~20260101", "no series here", 5, device="num-a"))
        s("page", "", task("n2", "pc", 5, device="page"), task("n3", "of nobody", 5, device="long-gone"))
        ids = lambda: self.req("POST", "/api/live", {"deviceId": "num-a"}, key=self.key)[1]["ids"]
        first = ids()
        codes = [d["code"] for d in first]
        self.assertEqual(len(set(codes)), len(codes), "no two are the same")
        self.assertTrue(all(len(c) == 4 and c.isdigit() and c[0] != "0" for c in codes))
        self.assertGreater(len(first), 30, "also of devices that are no longer listed")
        b = by()
        self.assertEqual((b["n1"], b["n2"], b["n3"]), ("num-a", "pc", ""))
        # a later change by another device, with or without the word of an older app, does not move it
        s("num-b", "Tablet", task("n1", "changed", 9, device="num-b"), dict(task("n2", "changed", 9, device="num-b"), by="num-b"))
        s("num-b", "Tablet", task("n1~20270101", "the next one", 9, device="num-b"))
        b = by()
        self.assertEqual((b["n1"], b["n2"], b["n1~20270101"]), ("num-a", "pc", "num-a"))
        # another name, the same number
        s("num-a", "Red phone")
        code = lambda l: [d["code"] for d in l if d["id"] == "num-a"]
        self.assertEqual(code(ids()), code(first))
        self.assertEqual([d["name"] for d in ids() if d["id"] == "num-a"], ["Red phone"])
        self.assertEqual(S.read_json(S.state_path(), {})["ids"]["num-a"]["code"], code(first)[0])

    def test_tasks_from_before_the_numbers(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "tasks.json")
            S.write_json(p, {"epoch": "e", "seq": 7, "tasks": {"o": dict(task("o", "old", 5), _seq=3)}})
            st = S.Store(p)
            out = st.sync([], 7, "e")
            self.assertEqual((out["seq"], [t["by"] for t in out["tasks"]]), (8, [""]), "every device hears of it once")
            self.assertEqual(out["tasks"][0]["title"], "old")
            self.assertEqual(S.Store(p).seq, 8)

    def test_look_of_the_wall(self):
        look = {"name": "Thread", "colors": ["ECE7DD", "#FFFDF8", "8e2f2a", "DFE6E4", "24211D", "A5352E"],
                "kit": {"tick": "Round", "corner": 99, "bad": "a;b", "x": {"y": 1}}}
        self.assertEqual(self.req("POST", "/api/look", {"look": look})[0], 401, "only with the code")
        self.assertEqual(self.req("POST", "/api/look", {"look": look}, key=self.key)[0], 200)
        st, v, _ = self.req("POST", "/api/live", {"deviceId": "phone-aaaa"}, key=self.key)
        self.assertEqual((st, v["look"]["name"], v["look"]["colors"][2]), (200, "Thread", "8E2F2A"))
        self.assertEqual(v["look"]["kit"], {"tick": "Round", "corner": 40}, "only plain words and a sane corner get through")
        for bad in (None, {}, {"colors": ["zz"] * 6}, {"colors": ["FFFFFF"] * 5}, "x", {"colors": "FFFFFF"}):
            self.assertEqual(self.req("POST", "/api/look", {"look": bad}, key=self.key)[0], 400)
        self.assertEqual(self.req("POST", "/api/look", {"wish": "Kite"}, key=self.key)[0], 200)
        self.assertEqual(self.sync()[1]["wish"]["name"], "Kite", "the wall hears of it with its next sync")
        for bad in ("", "x" * 41, 5, None):
            self.assertEqual(self.req("POST", "/api/look", {"wish": bad}, key=self.key)[0], 400)

    def test_texts_between_devices(self):
        send = lambda **b: self.req("POST", "/api/send", dict({"deviceId": "phone-aaaa", "deviceName": "Pixel", "to": "phone-bbbb", "text": "hi"}, **b), key=self.key)[0]
        get = lambda did: self.req("POST", "/api/live", {"deviceId": did}, key=self.key)[1]["texts"]
        self.assertEqual(send(text=" https://example.com "), 200)
        self.assertEqual(send(text="x" * 9000), 200)
        for bad in ({"text": ""}, {"text": "  "}, {"text": 3}, {"to": ""}, {"to": None}, {"to": "x" * 65}):
            self.assertEqual(send(**bad), 400)
        got = get("phone-bbbb")
        self.assertEqual([len(t["text"]) for t in got], [19, 5000])
        self.assertEqual(get("phone-aaaa"), [], "nobody else gets it")
        self.assertEqual(S.Board().texts, S.BOARD.texts, "kept when the hub starts again")
        self.req("POST", "/api/send/got", {"deviceId": "phone-aaaa", "ids": [got[0]["id"]]}, key=self.key)
        self.assertEqual(len(get("phone-bbbb")), 2, "another device can't remove it")
        self.req("POST", "/api/send/got", {"deviceId": "phone-bbbb", "ids": [got[0]["id"], 5, None]}, key=self.key)
        self.assertEqual(len(get("phone-bbbb")), 1)
        for _ in range(60):
            send()
        self.assertEqual(len(S.BOARD.texts), S.Board.KEEP)
        self.assertEqual(self.req("POST", "/api/send", {"to": "pc", "text": "x"})[0], 401)

    def test_live_answers_at_once(self):
        rev = self.req("POST", "/api/live", {"deviceId": "phone-aaaa"}, key=self.key)[1]["rev"]
        out = {}

        def wait():
            t0 = time.time()
            out["v"] = self.req("POST", "/api/live", {"deviceId": "phone-aaaa", "rev": rev, "wait": 4}, key=self.key)[1]
            out["s"] = time.time() - t0
        th = threading.Thread(target=wait)
        th.start()
        time.sleep(0.5)
        self.sync([task("live1", "now", 5000)])
        th.join()
        self.assertTrue(0.4 < out["s"] < 1.5, "answered when the task came, after %.2f s" % out["s"])
        self.assertEqual(out["v"]["seq"], S.STORE.seq)
        t0 = time.time()
        self.req("POST", "/api/live", {"deviceId": "phone-aaaa", "rev": out["v"]["rev"], "wait": 1}, key=self.key)
        self.assertTrue(0.9 < time.time() - t0 < 2.5, "nothing new: waits as long as asked")
        for bad in ("x", None, True, -5):
            self.assertEqual(self.req("POST", "/api/live", {"deviceId": "phone-aaaa", "rev": 1, "wait": bad}, key=self.key)[0], 200)
        self.assertEqual(S.BOARD.waiting, 0)

    def test_restore_backup_gets_new_epoch(self):
        d = tempfile.mkdtemp(dir=self.tmp.name)
        live = os.path.join(d, "tasks.json")
        st = S.Store(live)
        st.sync([task("r1", "Keep me", 1000)], 0, "")
        old_epoch = st.epoch
        backup = os.path.join(d, "backup.json")
        S.write_json(backup, {"epoch": old_epoch, "seq": 1,
                              "tasks": {"r1": dict(task("r1", "Keep me", 1000), _seq=1),
                                        "bad": {"id": "bad"}}})  # invalid entry is dropped
        self.assertEqual(S.restore_backup(backup, live), 1)
        restored = S.Store(live)
        self.assertNotEqual(restored.epoch, old_epoch, "devices must re-send everything")
        res = restored.sync([], 1, old_epoch)  # a device still on the old epoch gets everything
        self.assertEqual([t["id"] for t in res["tasks"]], ["r1"])
        self.assertTrue(any(f.startswith("pre-restore-") for f in os.listdir(os.path.join(d, "backups"))))
        with self.assertRaises(ValueError):
            S.restore_backup(os.path.join(d, "missing.json"), live)

    def test_shutdown_needs_key_and_this_pc(self):
        st, _, _ = self.req("POST", "/api/shutdown", {})
        self.assertEqual(st, 401, "no pairing code")
        st, _, _ = self.req("POST", "/api/shutdown", {}, key=self.key, host="evil.example:8765")
        self.assertEqual(st, 403, "DNS rebinding / other hosts")
        self.assertFalse(S.STOP.is_set())

    def test_pairinfo_has_android_link(self):
        class FakeCerts:
            def ca_pem(self):
                return b"x"

            def ca_fingerprint(self):
                return "ab" * 32
        old = (S.CERTS, S.HTTPS_SERVER, S.local_ips)
        S.CERTS, S.HTTPS_SERVER, S.local_ips = FakeCerts(), True, lambda: ["192.168.1.20"]
        try:
            info = S.pair_info()
        finally:
            S.CERTS, S.HTTPS_SERVER, S.local_ips = old
        a = info["addresses"][0]
        self.assertEqual(info["caFingerprint"], "ab" * 32)
        self.assertTrue(a["androidUrl"].startswith("taskbridge://pair?host=192.168.1.20&port="))
        self.assertIn("fp=" + "ab" * 32, a["androidUrl"])
        self.assertIn("&fp=" + "ab" * 32, a["setupUrl"])

    def test_apk_route(self):
        d = tempfile.mkdtemp(dir=self.tmp.name)
        old = S.APK_PATHS
        try:
            S.APK_PATHS = [os.path.join(d, "missing.apk")]
            st, _, _ = self.req("GET", "/TaskBridge.apk")
            self.assertEqual(st, 404)
            with open(os.path.join(d, "TaskBridge.apk"), "wb") as f:
                f.write(b"PK-apk")
            S.APK_PATHS = [os.path.join(d, "TaskBridge.apk")]
            st, body, r = self.req("GET", "/TaskBridge.apk")
            self.assertEqual((st, body), (200, b"PK-apk"))
            self.assertEqual(r.getheader("Content-Type"), "application/vnd.android.package-archive")
        finally:
            S.APK_PATHS = old

    def test_installed_copy_uses_user_data_dir(self):
        d = tempfile.mkdtemp(dir=self.tmp.name)
        old_app, old_env = S.APP_DIR, os.environ.pop("TASKBRIDGE_DATA", None)
        home = os.path.join(d, "home")
        try:
            S.APP_DIR = d
            os.environ["APPDATA"] = os.environ["XDG_DATA_HOME"] = home
            self.assertEqual(S.pick_data_dir(), os.path.join(d, "data"))
            open(os.path.join(d, "installed"), "w").close()
            self.assertEqual(S.pick_data_dir(), S.user_data_dir())
            self.assertTrue(S.user_data_dir().startswith(home) or "Library" in S.user_data_dir())
        finally:
            S.APP_DIR = old_app
            if old_env is not None:
                os.environ["TASKBRIDGE_DATA"] = old_env

    def test_chunked_body_is_read(self):
        # A body sent in chunks (no Content-Length) must not be read as an empty sync.
        body = json.dumps({"changes": [task("chunk1", "Sent in chunks", 5000)], "since": 0}).encode()
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        c.putrequest("POST", "/api/sync")
        c.putheader("X-TaskBridge-Key", self.key)
        c.putheader("Content-Type", "application/json")
        c.putheader("Transfer-Encoding", "chunked")
        c.endheaders()
        for part in (body[:10], body[10:]):
            c.send(b"%x\r\n%s\r\n" % (len(part), part))
        c.send(b"0\r\n\r\n")
        r = c.getresponse()
        data = json.loads(r.read().decode())
        c.close()
        self.assertEqual(r.status, 200)
        self.assertIn("Sent in chunks", [t["title"] for t in data["tasks"]])

    def test_wrong_key_answer_is_not_a_connection_reset(self):
        # The hub must read the whole body even when it refuses the request: closing a connection with
        # unread data makes the OS reset it, and the client sees "connection reset" instead of a 401.
        # (Seen on Windows; Linux loopback usually still delivers the answer, so this mostly guards Windows CI.)
        body = json.dumps({"changes": [task("x%d" % i, "t" * 500, 1) for i in range(600)], "since": 0}).encode()
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        c.request("POST", "/api/sync", body=body, headers={"X-TaskBridge-Key": "WRONG-WRONG-WRNG",
                                                           "Content-Type": "application/json"})
        r = c.getresponse()
        self.assertEqual(r.status, 401)
        self.assertEqual(json.loads(r.read().decode()), {"error": "bad-key"})
        c.close()

    def test_tie_break_is_deterministic(self):
        self.sync([task("t2", "from a", 5000, device="aaa")])
        self.sync([task("t2", "from b", 5000, device="bbb")])
        st, r, _ = self.sync()
        self.assertEqual([t["title"] for t in r["tasks"] if t["id"] == "t2"], ["from b"])

    def test_epoch_change_sends_everything(self):
        self.sync([task("t3", "x", 10)])
        st, r, _ = self.sync(since=10 ** 6, epoch="some-other-hub")
        self.assertTrue(any(t["id"] == "t3" for t in r["tasks"]))

    def test_bad_input_is_cleaned(self):
        st, r, _ = self.sync([{"id": "t4", "title": "x" * 900, "updatedAt": 50, "due": "not-a-date",
                               "status": "hacked", "priority": "high", "evil": "<script>"},
                              {"no": "id"}, "junk", {"id": "t5"}])
        t4 = [t for t in r["tasks"] if t["id"] == "t4"][0]
        self.assertEqual((len(t4["title"]), t4["due"], t4["status"], t4["priority"]), (500, None, "todo", "high"))
        self.assertNotIn("evil", t4)
        self.assertFalse(any(t["id"] == "t5" for t in r["tasks"]), "task without updatedAt is rejected")

    def test_repeat_is_kept_and_checked(self):
        good = ["1d", "12w", "w135", "1m31", "1y29", "2m"]
        bad = ["", "every day", "0d", "w7", "1m32", "1d5", "1w ", 5, None]
        for value in good:
            self.assertEqual(S.clean_task(task("r", "Rent", 1, repeat=value))["repeat"], value)
        for value in bad:
            self.assertIsNone(S.clean_task(task("r", "Rent", 1, repeat=value))["repeat"], value)
        self.assertIsNone(S.clean_task(task("r", "Rent", 1))["repeat"])

    def test_pairinfo_only_for_this_pc(self):
        st, body, r = self.req("GET", "/api/pairinfo", host="localhost:8765")
        self.assertEqual(st, 200)
        self.assertEqual(body["key"], self.key)
        self.assertIsNone(r.getheader("Access-Control-Allow-Origin"), "no CORS: other sites can't read it")
        st, _, _ = self.req("GET", "/api/pairinfo", host="evil.example:8765")  # DNS-rebinding attempt
        self.assertEqual(st, 403)

    def test_static_and_traversal(self):
        st, body, r = self.req("GET", "/")
        self.assertEqual(st, 200)
        self.assertIn(b"Task String", body)
        self.assertIn("default-src 'self'", r.getheader("Content-Security-Policy"))
        for bad in ("/../hub/server.py", "/%2e%2e/hub/server.py", "/..%2fhub%2fserver.py", "/../data/config.json",
                    "/phone.html"):
            st, _, _ = self.req("GET", bad)
            self.assertEqual(st, 404, bad)
        st, body, _ = self.req("GET", "/phone")
        self.assertEqual(st, 200)
        self.assertNotIn(b"{{HTTPS_PORT}}", body)

    def test_manifest_pairing(self):
        st, m, _ = self.req("GET", "/manifest.webmanifest")
        self.assertEqual(m["start_url"], "/")
        st, m, _ = self.req("GET", "/manifest.webmanifest?pair=" + self.key)
        self.assertEqual(m["start_url"], "/?pair=" + S.norm_key(self.key))
        st, m, _ = self.req("GET", "/manifest.webmanifest?pair=AAAABBBBCCCC")
        self.assertEqual(m["start_url"], "/")

    def test_config_validation(self):
        st, c, _ = self.req("POST", "/api/config", {"digestTime": "25:99", "openOnSignIn": "always",
                                                    "ntfyUrl": "javascript:alert(1)", "syncKey": "HACK"}, key=self.key)
        self.assertEqual(st, 200)
        self.assertEqual(c["openOnSignIn"], "always")
        self.assertNotEqual(c["digestTime"], "25:99")
        self.assertNotEqual(c.get("ntfyUrl"), "javascript:alert(1)")
        self.assertEqual(S.CFG["syncKey"], self.key, "pairing key can't be changed remotely")
        st, _, _ = self.req("POST", "/api/config", {"openOnSignIn": "daily"}, key="nope")
        self.assertEqual(st, 401)

    def test_rate_limit(self):
        for _ in range(20):
            self.sync(key="BAD")
        st, _, _ = self.sync()  # even the right key is refused for a while after many wrong guesses
        self.assertEqual(st, 401)
        S.LIMITER.fails.clear()
        st, _, _ = self.sync()
        self.assertEqual(st, 200)

    def test_brief_text(self):
        today = "2026-12-11"
        tasks = [task("a", "Call bank", 1, due=today, time="11:00"),
                 task("b", "Old thing", 1, due="2026-12-01"),
                 task("c", "Writing", 1, status="doing"),
                 task("d", "Someday", 1),
                 task("e", "Gone", 1, deleted=True, due=today),
                 task("f", "Finished", 1, status="done", due=today)]
        text = S.brief_text(tasks, today)
        self.assertTrue(text.startswith("1 due today, 1 in progress, 1 overdue, 1 pending"))
        self.assertIn("Call bank at 11:00", text)
        self.assertNotIn("Gone", text)
        self.assertNotIn("Finished", text)


FP = "ab" * 32
NONCE = "0123456789abcdef" * 2
PHONE = "phone-0001"


class PairingTest(unittest.TestCase):
    """Pairing without typing a code: both sides press Connect, in any order."""

    def setUp(self):
        self.events = []
        self.p = N.Pairings(lambda: FP, lambda: "KEY", lambda e, ph: self.events.append((e, ph["name"], ph["code"])))

    def hello(self, device=PHONE, fp=FP, ip="192.168.1.9", name="Pixel 8"):
        r = self.p.request(device, name, N.commitment(NONCE, fp, device), ip)
        return r, bool(r) and self.p.reveal(r["id"], r["secret"], NONCE)

    def poll(self, r, want):
        return self.p.poll(r["id"], r["secret"], want)

    def test_phone_first_then_pc(self):
        r, ok = self.hello()
        self.assertTrue(ok)
        number = N.match_number(FP, NONCE, r["nonce"], PHONE)
        self.assertRegex(number, r"^\d{4}$")
        self.assertEqual(self.poll(r, False), {"state": "available"})
        self.assertEqual(self.poll(r, True), {"state": "waiting"})
        self.assertEqual(self.p.phones()[0]["code"], number, "both screens show the same number")
        self.p.answer(r["id"], True)
        self.assertEqual(self.poll(r, True), {"state": "connected", "key": "KEY"})
        self.assertEqual([e[0] for e in self.events], ["available", "waiting", "connected"])

    def test_pc_first_then_phone(self):
        r, _ = self.hello()
        self.p.answer(r["id"], True)
        self.assertEqual(self.poll(r, False), {"state": "approved"}, "no key before the phone's owner agrees")
        self.assertEqual(self.poll(r, True)["key"], "KEY")
        self.assertEqual([e[0] for e in self.events], ["available", "connected"])

    def test_no_key_without_both(self):
        r, _ = self.hello()
        self.p.answer(r["id"], False)
        self.assertEqual(self.poll(r, True), {"state": "declined"})
        self.assertEqual(self.p.poll(r["id"], "wrong", True), {"state": "gone"})
        self.assertEqual(self.p.phones(), [])
        n = len(self.events)
        self.hello()
        self.assertEqual(len(self.events), n, "after Not now the phone doesn't notify again by itself")

    def test_somebody_in_between(self):
        # The phone saw another certificate than ours: its commitment doesn't fit.
        r, ok = self.hello(fp="cd" * 32)
        self.assertFalse(ok)
        self.assertEqual(self.poll(r, True), {"state": "gone"})
        self.assertNotEqual(N.match_number(FP, NONCE, "00" * 16, PHONE), N.match_number("cd" * 32, NONCE, "00" * 16, PHONE))
        self.assertEqual(self.events, [])

    def test_limits_and_cleanup(self):
        self.assertIsNone(self.p.request("x", "n", "ab" * 32, "192.168.1.9"))
        self.assertIsNone(self.p.request(PHONE, "n", "zz", "192.168.1.9"))
        got = [self.hello("phone-%04d" % i, ip="192.168.1.%d" % i)[1] for i in range(12)]
        self.assertEqual(sum(got), N.MAX_PENDING)
        for v in self.p.items.values():
            v["polled"] -= N.POLL_TIMEOUT + 1
        self.assertEqual(self.p.phones(), [], "a phone that went away disappears")
        many = [self.p.request(PHONE, "n", "ab" * 32, "192.168.1.77") for _ in range(25)]
        self.assertIsNone(many[-1], "one address can't flood the PC")
        self.assertEqual(N.clean_name("  Pixel\n\x00 8 " + "x" * 99), ("Pixel 8 " + "x" * 99)[:40])

    def test_discovery_answers_and_hides_secrets(self):
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        d = N.Discovery(port, lambda: {"id": N.hub_id(FP), "name": "pc", "fp": FP}, lambda: [])
        d.start()
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as c:
                c.settimeout(3)
                for junk in (b"junk", b"[]", b'{"tb":1,"t":"hub"}'):
                    c.sendto(junk, ("127.0.0.1", port))
                c.sendto(b'{"tb":1,"t":"who"}', ("127.0.0.1", port))
                self.assertEqual(json.loads(c.recv(2048)), {"id": FP[:16], "name": "pc", "fp": FP, "tb": 1, "t": "hub"})
        finally:
            d.close()


class PairHttpTest(HubTest):
    """The same over the hub's own HTTP(S) servers. (Also re-runs HubTest's checks against this instance.)"""

    def test_pairing_needs_https_and_nearby_is_local(self):
        for path in ("/api/pair/request", "/api/pair/reveal", "/api/pair/poll"):
            st, body, _ = self.req("POST", path, {})
            self.assertEqual((st, body["error"]), (403, "https only"))
        self.assertEqual(self.req("GET", "/api/nearby", host="192.168.1.5:8765")[0], 403)
        self.assertEqual(self.req("POST", "/api/nearby/answer", {"id": "x", "accept": True})[0], 401)
        self.assertEqual(self.req("POST", "/api/nearby/answer", {"id": "x", "accept": True}, key=self.key,
                                  host="evil.example")[0], 403)
        self.assertEqual(self.req("POST", "/api/firewall", {}, key=self.key, host="192.168.1.5")[0], 403)
        self.assertNotIn(self.key, json.dumps(self.req("GET", "/api/ping")[1]))

    def test_connected_phones_are_listed(self):
        self.req("POST", "/api/sync", {"deviceId": "pc-page"}, key=self.key)
        self.req("POST", "/api/sync", {"deviceId": "ph1", "deviceName": "Pixel 8"}, key=self.key)
        st, body, _ = self.req("GET", "/api/nearby", host="localhost:1")
        self.assertEqual([(d["name"], d["online"]) for d in body["devices"]], [("Pixel 8", True)])
        self.assertEqual(S.read_json(S.state_path(), {})["devices"]["ph1"]["name"], "Pixel 8")


class FirewallTest(unittest.TestCase):
    EXE = r"C:\Users\Me\AppData\Local\Programs\TaskBridge\python\pythonw.exe"

    def rule(self, action="Allow", extra="", app=None, active="TRUE"):
        return "v2.31|Action=%s|Active=%s|Dir=In|%sApp=%s|Name=TaskBridge|" % (action, active, extra, app or self.EXE)

    def test_rules(self):
        j = lambda *r: W.judge_rules(r, self.EXE)
        self.assertEqual(j(), "missing")
        self.assertEqual(j(self.rule(extra="Profile=Private|")), "missing", "home Wi-Fi is often marked Public by Windows")
        self.assertEqual(j(self.rule(extra="Profile=Domain|Profile=Private|"), self.rule(extra="Profile=Public|RA4=LocalSubnet|")), "ok")
        self.assertEqual(j(self.rule()), "ok")
        self.assertEqual(j(self.rule(app=self.EXE.upper())), "ok")
        self.assertEqual(j(self.rule(extra="Protocol=17|")), "missing", "UDP only is not enough")
        self.assertEqual(j(self.rule(), self.rule("Block", "Protocol=6|Profile=Public|")), "blocked")
        self.assertEqual(j(self.rule(active="FALSE")), "missing")
        self.assertEqual(j(self.rule(app=r"C:\other.exe")), "missing")

    def test_installer_uses_the_same_command(self):
        root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "packaging", "windows", "installer.nsi")
        nsi = open(root, encoding="utf-8").read()
        var = {k: re.search(r"StrCpy \$%s '(.*)'\n" % k, nsi[nsi.index('Section "Let my phone'):]).group(1) for k in "12"}
        cmd = re.search(r"""ExecShellWait "runas" "\$SYSDIR\\cmd.exe" '(.*)' SW_HIDE""", nsi).group(1)
        for _ in range(2):
            cmd = cmd.replace("$2", var["2"]).replace("$1", var["1"])
        cmd = cmd.replace("${FW_RULE}", "TaskBridge").replace("$SYSDIR", r"C:\Windows\System32").replace("$INSTDIR", self.EXE[:-len(r"\python\pythonw.exe")])
        squeeze = lambda t: re.sub(r"\s+", " ", t)
        self.assertEqual(squeeze(cmd), squeeze(W.firewall_params(self.EXE, r"C:\Windows\System32\netsh.exe")))
        self.assertLess(len(cmd) + 80, 1024, "NSIS cuts strings at 1023 characters")


if __name__ == "__main__":
    unittest.main()
