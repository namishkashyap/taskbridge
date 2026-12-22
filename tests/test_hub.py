"""Hub tests. Run from the project folder:  python -m unittest discover -s tests -v"""
import http.client
import json
import os
import sys
import tempfile
import threading
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "hub"))
import server as S  # noqa: E402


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
        self.assertIn(b"TaskBridge", body)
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


if __name__ == "__main__":
    unittest.main()
