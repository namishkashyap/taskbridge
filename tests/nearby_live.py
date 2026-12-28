"""Starts a real hub and runs the Android app's discovery and pairing code (tests/android/NearbyTest.java) on it.
Run from the project folder:  python3 tests/nearby_live.py   (needs the Android build tools, see docs/development.md)"""
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts", "build"))
import build_android as B  # noqa: E402


def free_port(kind):
    with socket.socket(socket.AF_INET, kind) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def main():
    with tempfile.TemporaryDirectory() as tmp:
        http, https, udp = free_port(socket.SOCK_STREAM), free_port(socket.SOCK_STREAM), free_port(socket.SOCK_DGRAM)
        with open(os.path.join(tmp, "config.json"), "w") as f:
            json.dump({"httpPort": http, "httpsPort": https, "discoveryPort": udp, "openOnSignIn": "never", "digestEnabled": False}, f)
        with open(os.path.join(tmp, "out.txt"), "w") as log:
            hub = subprocess.Popen([sys.executable, os.path.join(ROOT, "hub", "server.py"), "--no-open"],
                                   env=dict(os.environ, TASKBRIDGE_DATA=tmp, PATH="/nonexistent"), stdout=log, stderr=log)
            try:
                opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
                for _ in range(150):
                    try:
                        if json.load(opener.open("http://localhost:%d/api/ping" % http, timeout=2))["hub"]["fp"]:
                            break
                    except OSError:
                        pass
                    time.sleep(0.2)
                key = json.load(open(os.path.join(tmp, "config.json")))["syncKey"]
                classes = os.path.join(tmp, "classes")
                os.makedirs(classes)
                cp = B.compile_tests(classes)
                return subprocess.run(["java", "-cp", cp, "app.taskbridge.android.NearbyTest",
                                       str(udp), str(http), str(https), key], timeout=90).returncode
            finally:
                hub.terminate()
                hub.wait(10)


if __name__ == "__main__":
    sys.exit(main())
