"""New versions: which one is taken, the download, and how the release build numbers them."""
import hashlib
import http.server
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path[:0] = [os.path.join(ROOT, "hub"), os.path.join(ROOT, "scripts", "build")]
import build_release  # noqa: E402
import release  # noqa: E402
import updates  # noqa: E402

SETUP = b"a new installer" * 1000


class Server(http.server.BaseHTTPRequestHandler):
    files = {}

    def do_GET(self):
        data = self.files.get(self.path)
        self.send_response(200 if data is not None else 404)
        self.end_headers()
        self.wfile.write(data or b"")

    def log_message(self, *a):
        pass


class Base(unittest.TestCase):
    def setUp(self):
        self.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Server)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.addCleanup(self.srv.server_close)
        self.addCleanup(self.srv.shutdown)
        self.base = "http://127.0.0.1:%d/releases" % self.srv.server_port
        Server.files = {}
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.app, self.data = os.path.join(tmp.name, "app"), os.path.join(tmp.name, "data")
        os.mkdir(self.app)
        os.mkdir(self.data)
        with open(os.path.join(self.app, "release.json"), "w") as f:
            json.dump({"base": self.base, "channel": "stable"}, f)
        open(os.path.join(self.app, "installed"), "w").close()

    def put(self, path, version, data=SETUP, sha=None):
        tag = "beta" if "beta" in version else "v" + version
        Server.files["/releases/download/%s/S-%s.exe" % (tag, version)] = data
        Server.files["/releases/" + path] = json.dumps({"version": version, "notes": "More", "files": {"windows": {
            "name": "S-%s.exe" % version, "url": "%s/download/%s/S-%s.exe" % (self.base, tag, version), "size": len(SETUP),
            "sha256": sha or hashlib.sha256(SETUP).hexdigest()}}}).encode()

    def make(self, version="1.9.0"):
        with mock.patch.object(updates, "WINDOWS", True):
            return updates.Updates(self.app, self.data, version)

    def until(self, u, *states):
        for _ in range(200):
            if u.view()["state"] in states:
                return u.view()
            time.sleep(0.02)
        self.fail("still " + u.view()["state"])


class UpdateTest(Base):
    def test_order(self):
        up = ["1.8.0", "1.9.0-beta.1", "1.9.0-beta.12", "1.9.0", "1.9.1-beta.1", "1.10.0", "2.0.0"]
        self.assertEqual(sorted(reversed(up), key=updates.order), up)
        self.assertEqual(sorted(reversed(up), key=build_release.version_code), up)
        self.assertGreater(build_release.version_code("1.9.0-beta.1"), 10800)      # the number Android has of 1.8.0
        self.assertEqual([updates.order(v) for v in ("1.9", "v1.9.0", "1.9.0-rc.1", None, 3)], [None] * 5)

    def test_finds_and_installs(self):
        self.put("latest/download/update.json", "1.9.1")
        u = self.make()
        self.assertEqual(u.view()["state"], "idle")
        u.ask({"do": "check"})
        v = self.until(u, "available")
        self.assertEqual((v["version"], v["notes"], v["size"]), ("1.9.1", "More", len(SETUP)))
        ran = []

        def run(path):
            with open(path, "rb") as f:
                ran.append(f.read())
        with mock.patch.object(updates, "run_installer", run), mock.patch.object(updates, "WAIT", 0.3):
            u.ask({"do": "install"})
            self.assertIn("did not finish", self.until(u, "error")["message"])
            self.assertTrue(ran == [SETUP], "the installer ran once, whole")
        # the next start, by the new version: the window comes back once, the installer goes
        u.reopen = True
        u._keep()
        n = self.make("1.9.1")
        self.assertTrue(n.was_open)
        self.assertFalse(self.make("1.9.1").was_open)
        self.assertFalse(os.path.exists(os.path.join(self.data, "updates")))

    def test_refuses_a_damaged_file(self):
        self.put("latest/download/update.json", "1.9.1", data=SETUP[:-1] + b"x")
        u = self.make()
        with mock.patch.object(updates, "run_installer") as run:
            for sent in (SETUP[:-1] + b"x", SETUP[:-1], SETUP + b"x"):
                Server.files["/releases/download/v1.9.1/S-1.9.1.exe"] = sent
                u.ask({"do": "check"})
                self.until(u, "available")
                u.ask({"do": "install"})
                self.assertIn("damaged", self.until(u, "error")["message"])
            run.assert_not_called()
        self.assertEqual(os.listdir(os.path.join(self.data, "updates")), [])

    def test_channels(self):
        self.put("latest/download/update.json", "1.9.1")
        self.put("download/beta/update.json", "1.9.2-beta.4")
        u = self.make("1.9.1")
        u.ask({"do": "check"})
        self.assertEqual(self.until(u, "idle")["version"], None)
        u.ask({"channel": "beta", "do": "check"})
        self.assertEqual(self.until(u, "available")["version"], "1.9.2-beta.4")
        self.assertEqual(self.make("1.9.1").view()["channel"], "beta")
        # back to stable: no older version is put over a beta
        b = self.make("1.9.2-beta.4")
        b.ask({"channel": "stable", "do": "check"})
        self.assertEqual(self.until(b, "idle")["version"], None)
        # a finished version ends the betas before it
        self.put("latest/download/update.json", "1.9.2")
        b.ask({"channel": "beta", "do": "check"})
        self.assertEqual(self.until(b, "available")["version"], "1.9.2")

    def test_takes_only_files_of_the_releases(self):
        sha, ok = "a" * 64, self.base + "/download/v1/x.exe"

        def pick(**change):
            f = dict({"name": "x.exe", "url": ok, "size": 5, "sha256": sha}, **change)
            return updates.pick([{"version": "1.9.1", "files": {"windows": f}}], "1.9.0", self.base)
        self.assertEqual(pick()["url"], ok)
        for bad in ({"url": "https://evil.example/x.exe"}, {"url": self.base + "/download/../x.exe"}, {"name": "..\\x.exe"}, {"name": "a/b.exe"},
                    {"size": 0}, {"size": "5"}, {"sha256": "A" * 64}, {"sha256": None}):
            self.assertIsNone(pick(**bad), bad)
        self.assertIsNone(updates.pick([None, [], {"version": "1.9.1"}, {"version": "1.9.1", "files": []}], "1.9.0", self.base))

    def test_by_itself_only_when_nobody_is_there(self):
        self.put("latest/download/update.json", "1.9.1")
        u = self.make()
        u.next = 0
        with mock.patch.object(u, "install") as install, mock.patch.object(updates, "idle_seconds") as idle, mock.patch.object(updates, "window_open") as window:
            u.tick()
            self.until(u, "available")
            for seconds, is_open in ((10, False), (9999, True)):
                idle.return_value, window.return_value = seconds, is_open
                u.tick()
            install.assert_not_called()
            u.ask({"auto": False})
            idle.return_value, window.return_value = 9999, False
            u.tick()
            install.assert_not_called()
            u.ask({"auto": True})
            u.tick()
            time.sleep(0.1)
            install.assert_called_once()

    def test_looks_when_opened(self):
        u = self.make()
        self.assertEqual(u.ask({"do": "look"})["state"], "checking")
        self.until(u, "idle")
        self.put("latest/download/update.json", "1.9.1")
        self.assertEqual(u.ask({"do": "look"})["state"], "idle", "it has just looked")
        u.checked -= updates.SOON * 1000
        u.ask({"auto": False})
        self.assertEqual(u.ask({"do": "look"})["state"], "idle", "turned off")
        u.ask({"auto": True})
        u.ask({"do": "look"})
        self.assertEqual(self.until(u, "available")["version"], "1.9.1")

    def test_quiet_without_a_release(self):
        os.remove(os.path.join(self.app, "release.json"))
        u = self.make()
        u.next = 0
        u.tick()
        self.assertEqual(u.ask({"do": "check"})["state"], "off")

    def test_offline_is_said(self):
        u = self.make()
        with mock.patch.object(u, "_open", side_effect=OSError()):
            u.ask({"do": "check"})
            self.assertIn("online", self.until(u, "error")["message"])

    def test_release_numbers(self):
        n = release.next_version
        self.assertEqual(n("main", "1.9.0", [], 20), "1.9.0")
        self.assertEqual(n("dev", "1.9.0", [], 20), "1.9.0-beta.20")
        self.assertEqual(n("main", "1.9.0", ["v1.9.0", "v1.8.0"], 3), "1.9.1")
        self.assertEqual(n("dev", "1.9.0", ["v1.9.0", "v1.10.2"], 0), "1.10.3-beta.1")
        self.assertEqual(n("main", "1.11.0", ["v1.10.2", "vx"], 3), "1.11.0")


if __name__ == "__main__":
    unittest.main()
