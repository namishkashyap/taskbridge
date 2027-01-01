"""The Mac app on a real Mac: it starts, answers, finds a new version and puts it in its own place.

  python3 tests/mac_update.py [<folder for a picture>]     Only for a Mac nobody works on (GitHub's): it uses the real data folder.

Builds the app twice with a stand-in for GitHub on this computer, installs the older one and asks it to update itself.
"""
import functools
import hashlib
import http.server
import json
import os
import platform
import shutil
import subprocess
import sys
import threading
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.expanduser("~/Library/Application Support/TaskBridge")
WORK = os.path.join(ROOT, "dist", "mac-test")
APP = os.path.expanduser("~/Applications/Task String.app")
ARM = platform.machine() == "arm64"
NEW = "1.99.1-beta.7"


def run(*cmd, **env):
    subprocess.run(cmd, cwd=ROOT, env=dict(os.environ, **env), check=True)


def ask(path, body=None, key=None):
    q = urllib.request.Request("http://127.0.0.1:%d%s" % (PORT, path), data=None if body is None else json.dumps(body).encode(), headers={"X-TaskBridge-Key": key or ""})
    with urllib.request.urlopen(q, timeout=5) as r:
        return json.load(r)


def until(what, test, seconds):
    end, last = time.time() + seconds, None
    while time.time() < end:
        try:
            last = test()
            if last:
                print("  ok  " + what, flush=True)
                return last
        except OSError as e:
            last = e
        time.sleep(.5)
    for name in ("taskbridge.log", "desktop-error.log", "updates.json"):
        if os.path.exists(os.path.join(DATA, name)):
            print("--- " + name, open(os.path.join(DATA, name)).read()[-3000:])
    sys.exit("FAILED: %s (%s)" % (what, last))


if sys.platform != "darwin" or os.path.exists(DATA):
    sys.exit("Only on a Mac where Task String was never used.")
os.makedirs(WORK)
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=WORK))
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = "http://127.0.0.1:%d/releases" % srv.server_port
old = open(os.path.join(ROOT, "hub", "server.py"), encoding="utf-8").read().split('\nVERSION = "')[1].split('"')[0]
zips = []
for version in (old, NEW):
    run(sys.executable, "scripts/build/release.py", "set", version)
    run(sys.executable, "scripts/build/build_desktop.py", "mac", "--chip", "osx-arm64" if ARM else "osx-x64", "--no-apk", "--out", WORK, TASKSTRING_RELEASES=base)
    zips.append("Task-String-%s-Mac-%s.zip" % (version, "Apple-silicon" if ARM else "Intel"))
run(sys.executable, "scripts/build/release.py", "set", old)
run("ditto", "-x", "-k", os.path.join(WORK, zips[0]), os.path.dirname(APP))
os.makedirs(os.path.join(WORK, "releases", "download", "beta"))
file = os.path.join(WORK, "releases", "download", "beta", zips[1])
shutil.move(os.path.join(WORK, zips[1]), file)
data = open(file, "rb").read()
with open(os.path.join(os.path.dirname(file), "update.json"), "w") as f:
    json.dump({"version": NEW, "notes": "A try", "files": {"mac-arm64" if ARM else "mac-x64": {"name": zips[1], "url": "%s/download/beta/%s" % (base, zips[1]),
                                                                                              "size": len(data), "sha256": hashlib.sha256(data).hexdigest()}}}, f)

run("open", APP)
config = os.path.join(DATA, "config.json")
until("the app starts and writes its settings", lambda: os.path.exists(config) and os.path.getsize(config), 60)
time.sleep(1)
PORT, KEY = (json.load(open(config)).get(k) for k in ("httpPort", "syncKey"))
until("it answers as " + old, lambda: ask("/api/ping")["version"] == old, 60)
ask("/api/sync", {"deviceId": "test-device", "since": 0, "epoch": "", "changes": [{"id": "kept", "title": "Still here", "updatedAt": 1, "createdAt": 1, "status": "todo"}]}, KEY)
update = lambda **b: ask("/api/update", b, KEY)
if update()["state"] == "off":
    sys.exit("FAILED: the app does not look for new versions")
if len(sys.argv) > 1:
    os.makedirs(sys.argv[1], exist_ok=True)
    time.sleep(3)
    subprocess.run(["screencapture", "-x", os.path.join(sys.argv[1], "mac.png")])
update(channel="beta", do="check")
until("it finds " + NEW, lambda: update()["state"] == "available", 30)
update(do="install")
until("it comes back as " + NEW, lambda: ask("/api/ping")["version"] == NEW, 120)
if not any(t["id"] == "kept" for t in ask("/api/sync", {"deviceId": "test-device", "since": 0, "epoch": "", "changes": []}, KEY)["tasks"]):
    sys.exit("FAILED: the task is gone")
state = update()
if state["state"] == "error" or state["channel"] != "beta":
    sys.exit("FAILED: after the update: %s" % state)
until("nothing is left behind", lambda: not os.path.exists(os.path.join(os.path.dirname(APP), ".Task String update")), 20)
quit_ = subprocess.run(["osascript", "-e", 'tell application id "app.taskstring.mac" to quit'], capture_output=True, text=True)
print("  quit:", quit_.returncode, quit_.stderr.strip())
until("it ends when the Mac asks it to", lambda: subprocess.run(["pgrep", "-f", APP], capture_output=True).returncode != 0, 15)
if "-128" in quit_.stderr:
    sys.exit("FAILED: it told the Mac that it will not end, which stops a log-out")
print("The Mac app updated itself from %s to %s and kept its tasks." % (old, NEW))
