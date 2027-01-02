"""
New versions of Task String from its GitHub releases.

release.json (written by the release build next to hub/) says where they are: {"base": ".../releases", "channel": "stable"}.
Without it this copy never looks. Each channel has one small list, update.json:

  stable  <base>/latest/download/update.json          the newest finished version   (branch main)
  beta    <base>/download/beta/update.json            the newest test version       (branch dev)

  {"version": "1.9.1", "notes": "...", "files": {"windows": {"name", "url", "size", "sha256"}, "android": ..., "mac-arm64": ...}}

Only files under <base>/download/ are taken, and only with the size and SHA-256 of the list. Nothing about this PC is sent.
Only the installed Windows copy updates itself; any other copy never looks.
"""
import ctypes
import hashlib
import json
import logging
import os
import re
import subprocess
import threading
import time
import urllib.error
import urllib.request

WINDOWS = os.name == "nt"
EVERY = 6 * 3600            # seconds between looks
AGAIN = 30 * 60             # after one that failed
SOON = 10 * 60              # opening the app looks too, but not more often than this
IDLE = 5 * 60               # the PC must be unused this long before an update by itself
WAIT = 180                  # the installer stops this hub long before
CHANNELS = ("stable", "beta")
VERSION_RE = re.compile(r"(\d{1,4})\.(\d{1,2})\.(\d{1,2})(?:-beta\.(\d{1,3}))?")


def order(version):
    """A tuple to compare versions with (None: not a version). 1.9.0-beta.3 comes before 1.9.0."""
    m = VERSION_RE.fullmatch(version) if isinstance(version, str) else None
    return tuple(int(x) for x in m.groups()[:3]) + (int(m.group(4) or 999),) if m else None


def feed_urls(base, channel):
    """Who wants betas also wants a finished version when that is the newer one."""
    stable = base + "/latest/download/update.json"
    return [stable, base + "/download/beta/update.json"] if channel == "beta" else [stable]


def pick(feeds, current, base):
    """The newest version in the lists that is newer than this one and has a file for Windows, or None."""
    best = None
    for f in feeds:
        v = order(f.get("version")) if isinstance(f, dict) else None
        file = (f.get("files") or {}).get("windows") if v and isinstance(f.get("files"), dict) else None
        if not isinstance(file, dict) or v <= order(current) or (best and v <= order(best["version"])):
            continue
        name, url, size, sha = (file.get(k) for k in ("name", "url", "size", "sha256"))
        if not (isinstance(name, str) and re.fullmatch(r"[\w.-]{1,100}", name) and isinstance(url, str) and url.startswith(base + "/download/")
                and ".." not in url and isinstance(size, int) and 0 < size < 1 << 30 and isinstance(sha, str) and re.fullmatch(r"[0-9a-f]{64}", sha)):
            logging.warning("The list of version %s is not right; left out", f.get("version"))
            continue
        best = {"version": f["version"], "notes": str(f.get("notes") or "")[:300], "name": name, "url": url, "size": size, "sha256": sha}
    return best


def idle_seconds():
    """How long nobody touched the mouse or the keyboard (Windows)."""
    class Last(ctypes.Structure):
        _fields_ = [("size", ctypes.c_uint), ("tick", ctypes.c_uint)]
    last = Last(ctypes.sizeof(Last), 0)
    if not ctypes.windll.user32.GetLastInputInfo(ctypes.byref(last)):
        return 0
    return ((ctypes.windll.kernel32.GetTickCount() - last.tick) & 0xFFFFFFFF) / 1000


def window_open():
    """Is the Task String window open? An update would close it."""
    out = subprocess.run(["tasklist", "/FI", "IMAGENAME eq Task String.exe", "/NH", "/FO", "CSV"], stdin=subprocess.DEVNULL,
                         stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=0x08000000).stdout   # CREATE_NO_WINDOW
    return b"Task String.exe" in out


class Updates:
    def __init__(self, app_dir, data_dir, version):
        self.version = version
        self.lock = threading.RLock()
        self.file = os.path.join(data_dir, "updates.json")
        self.folder = os.path.join(data_dir, "updates")
        info = self._read(os.path.join(app_dir, "release.json"))
        ours = WINDOWS and os.path.isfile(os.path.join(app_dir, "installed"))      # this copy can replace itself
        self.base = info.get("base") if ours and isinstance(info.get("base"), str) and re.match(r"https://|http://127\.0\.0\.1:", info["base"]) else ""
        kept = self._read(self.file)
        self.channel = kept.get("channel") if kept.get("channel") in CHANNELS else info.get("channel") if info.get("channel") in CHANNELS else "stable"
        self.auto = kept.get("auto") is not False
        self.was_open = kept.get("reopen") is True     # this is the start after an update asked for from the window
        self.reopen = False
        self.checked = kept.get("checkedAt") if isinstance(kept.get("checkedAt"), int) else 0
        self.state, self.message, self.found, self.progress = "idle", "", None, 0
        self.next = self.checked / 1000 + EVERY if self.checked <= time.time() * 1000 else 0
        if self.was_open:
            self._keep()        # once
        self._clean()

    @staticmethod
    def _read(path):
        try:
            with open(path, encoding="utf-8") as f:
                d = json.load(f)
            return d if isinstance(d, dict) else {}
        except (OSError, ValueError):
            return {}

    def _keep(self):
        try:
            with open(self.file, "w", encoding="utf-8") as f:
                json.dump({"channel": self.channel, "auto": self.auto, "checkedAt": self.checked, "reopen": self.reopen}, f)
        except OSError:
            logging.exception("updates.json was not saved")

    def _clean(self):
        """Installers that did their job."""
        try:
            for n in os.listdir(self.folder):
                os.remove(os.path.join(self.folder, n))
            os.rmdir(self.folder)
        except OSError:
            pass        # none there, or one is still running

    def view(self):
        with self.lock:
            f = self.found or {}
            return {"state": self.state if self.base else "off", "current": self.version, "version": f.get("version"), "size": f.get("size"),
                    "notes": f.get("notes"), "progress": self.progress, "message": self.message, "channel": self.channel, "auto": self.auto,
                    "checkedAt": self.checked}

    def ask(self, body):
        """From the app: {channel?, auto?, do?: check|install|look}; it says look when it is opened. Answers how things are."""
        if not self.base:
            return self.view()
        with self.lock:
            if body.get("channel") in CHANNELS and body["channel"] != self.channel and self.state not in ("downloading", "installing"):
                self.channel, self.found, self.state = body["channel"], None, "idle"
                self._keep()
            if isinstance(body.get("auto"), bool):
                self.auto = body["auto"]
                self._keep()
            if body.get("do") == "check" or body.get("do") == "look" and self.auto and not 0 <= time.time() * 1000 - self.checked < SOON * 1000:
                self._start("checking", self.check)
            elif body.get("do") == "install" and self.found:
                self.reopen = True
                self._start("downloading", self.install)
        return self.view()

    def _start(self, state, work):
        if self.state in ("checking", "downloading", "installing"):
            return
        self.state, self.message, self.progress = state, "", 0
        threading.Thread(target=work, daemon=True, name="update").start()

    def tick(self):
        """Every few seconds from the hub."""
        if not self.base or not self.auto:
            return
        with self.lock:
            if time.time() >= self.next:
                self._start("checking", self.check)
                return
            ready = self.state == "available"
        if ready and idle_seconds() >= IDLE and not window_open():
            with self.lock:
                if self.state == "available":
                    self._start("downloading", self.install)

    def _fail(self, message):
        with self.lock:
            self.state, self.message, self.next, self.reopen = "error", message, time.time() + AGAIN, False
            self._keep()
        logging.info("Update: %s", message)

    def _open(self, url):
        return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "TaskString", "Cache-Control": "no-cache"}), timeout=20)

    def check(self):
        channel, feeds = self.channel, []
        try:
            for url in feed_urls(self.base, channel):
                try:
                    with self._open(url) as r:
                        feeds.append(json.loads(r.read(1 << 20).decode("utf-8")))
                except urllib.error.HTTPError as e:
                    if e.code != 404:       # 404: nothing was released there yet
                        raise
            found = pick(feeds, self.version, self.base)
        except (OSError, ValueError):       # URLError is an OSError
            return self._fail("The list of versions could not be read. Is this PC online?")
        with self.lock:
            if channel != self.channel:     # changed meanwhile
                self.state = "idle"
                return self._start("checking", self.check)
            self.found, self.state = found, "available" if found else "idle"
            self.checked, self.next = int(time.time() * 1000), time.time() + EVERY
            self._keep()
        logging.info("Looked for a new version: %s", found["version"] if found else "none")

    def fetch(self):
        """Downloads the found version and returns the file. Raises ValueError when it is not what the list says."""
        f = self.found
        os.makedirs(self.folder, exist_ok=True)
        path = os.path.join(self.folder, f["name"])
        sha, got = hashlib.sha256(), 0
        with self._open(f["url"]) as r, open(path, "wb") as out:
            while True:
                part = r.read(1 << 17)
                if not part:
                    break
                got += len(part)
                if got > f["size"]:
                    break
                sha.update(part)
                out.write(part)
                self.progress = got * 100 // f["size"]
        if got != f["size"] or sha.hexdigest() != f["sha256"]:
            os.remove(path)
            raise ValueError("not the file of the list")
        return path

    def install(self):
        try:
            path = self.fetch()
        except ValueError:
            return self._fail("The download was damaged. Nothing was changed.")
        except OSError:
            return self._fail("The download stopped. Nothing was changed.")
        with self.lock:
            self.state = "installing"
            self._keep()
        logging.info("Installing version %s", self.found["version"])
        try:
            run_installer(path)
        except OSError as e:
            return self._fail("The installer did not start (%s)." % e)
        time.sleep(WAIT)
        self._fail("The installer did not finish. Nothing was changed.")


def run_installer(path):
    """It stops this hub, so it must not end with it."""
    flags = 0x00000008 | 0x00000200         # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
    for more in (0x01000000, 0):            # CREATE_BREAKAWAY_FROM_JOB, where that is allowed
        try:
            return subprocess.Popen([path, "/S"], cwd=os.path.dirname(path), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                    stderr=subprocess.DEVNULL, close_fds=True, creationflags=flags | more)
        except OSError:
            if not more:
                raise
