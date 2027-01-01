#!/usr/bin/env python3
"""
Build the TaskBridge download zips into dist/.

  python scripts/build/build_release.py              both zips
  python scripts/build/build_release.py --no-windows only the cross-platform zip (no download needed)

Produces
  dist/TaskBridge-<version>.zip          app only: needs Python 3.8+ on the computer (Mac, Linux, Windows)
  dist/TaskBridge-<version>-Windows.zip  same app plus its own Python, so Windows users install nothing

The Windows Python comes from the official "python" package on NuGet (published by the Python
Software Foundation). The file's SHA-256 is pinned below, so a changed download is refused.
It is trimmed (no pip, headers or import libraries) and goes into python/ in the zip.
Nothing here needs third-party packages.
"""

import argparse
import hashlib
import io
import os
import re
import subprocess
import sys
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# NuGet "python" package (x64 Windows) - version -> SHA-256 of the .nupkg
PINNED_PYTHON = {
    "3.14.11": "8a4fa1ea5416120d30b6488ac4757cd0ccca3f132e3b7da22d696ccad30090ae",
}
DEFAULT_PYTHON = "3.14.11"
NUGET_URL = "https://api.nuget.org/v3-flatcontainer/python/{v}/python.{v}.nupkg"

# What goes into a download (paths relative to the project root)
INCLUDE = [
    "hub", "web", "scripts/windows", "scripts/macos", "scripts/linux", "docs",
    "Install on Windows.bat", "Start TaskBridge.bat", "Uninstall TaskBridge.bat",
    "README.md", "CHANGELOG.md", "LICENSE", "THIRD_PARTY_NOTICES.md",
]
SKIP_DIRS = {"__pycache__", ".git", "node_modules", "data", "dist", "python"}
SKIP_FILES = {".DS_Store", "Thumbs.db"}

# Parts of the Windows Python we do not need
PY_DROP_PREFIXES = ("include/", "libs/", "Lib/ensurepip/", "Lib/pydoc_data/",
                    "Lib/site-packages/pip/", "Lib/site-packages/pip-")


def version():
    with open(os.path.join(ROOT, "hub", "server.py"), encoding="utf-8") as f:
        m = re.search(r'^VERSION = "([^"]+)"', f.read(), re.M)
    if not m:
        sys.exit("VERSION not found in hub/server.py")
    return m.group(1)


VERSION_RE = re.compile(r"(\d+)\.(\d+)\.(\d+)(?:-beta\.(\d+))?")


def version_parts(v):
    """(major, minor, patch, beta number or 0)"""
    m = VERSION_RE.fullmatch(v)
    if not m:
        sys.exit("Not a version: %s (1.9.0 or 1.9.0-beta.3)" % v)
    return tuple(int(x or 0) for x in m.groups())


def version_code(v):
    """One number that grows with every version: a beta comes before the version it leads to. Android compares it."""
    a, b, c, beta = version_parts(v)
    return (a * 10000 + b * 100 + c) * 1000 + min(beta or 999, 999)


def release_info():
    """Where new versions of this copy come from (release.json), or None: then the app does not look for any.
    The release build knows it from GitHub (GITHUB_REPOSITORY); a build on a PC from the git remote."""
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    if not repo:
        try:
            url = subprocess.run(["git", "remote", "get-url", "origin"], cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True).stdout.strip()
        except OSError:
            url = ""
        m = re.search(r"github\.com[/:]([\w.-]+/[\w.-]+?)(?:\.git)?$", url)
        repo = m.group(1) if m else ""
    base = os.environ.get("TASKSTRING_RELEASES") or (repo and "https://github.com/%s/releases" % repo)   # the variable is for tests
    return {"base": base, "channel": "beta" if version_parts(version())[3] else "stable"} if base else None


def app_files():
    out = []
    for item in INCLUDE:
        full = os.path.join(ROOT, item)
        if os.path.isfile(full):
            out.append(item)
        elif os.path.isdir(full):
            for d, dirs, files in os.walk(full):
                dirs[:] = sorted(x for x in dirs if x not in SKIP_DIRS)
                for name in sorted(files):
                    if name in SKIP_FILES or name.endswith(".pyc"):
                        continue
                    out.append(os.path.relpath(os.path.join(d, name), ROOT).replace(os.sep, "/"))
        else:
            sys.exit("missing: " + item)
    return out


def add(z, arcname, data, executable=False):
    info = zipfile.ZipInfo(arcname, date_time=(2026, 1, 1, 0, 0, 0))
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = ((0o755 if executable else 0o644) | 0o100000) << 16
    z.writestr(info, data)


def find_apk(v):
    """The Android app, if it has been built (scripts/build/build_android.py). The hub offers it to phones."""
    for p in (os.path.join(ROOT, "dist", "TaskBridge-%s.apk" % v), os.path.join(ROOT, "android", "build", "TaskBridge.apk")):
        if os.path.isfile(p):
            return p
    return None


def write_app(z, top, apk=None):
    if apk:
        with open(apk, "rb") as f:
            add(z, top + "/android/TaskBridge.apk", f.read())
    for rel in app_files():
        with open(os.path.join(ROOT, rel), "rb") as f:
            data = f.read()
        if rel.endswith(".bat") and b"\r\n" not in data:
            data = data.replace(b"\n", b"\r\n")  # cmd.exe needs Windows line endings
        add(z, top + "/" + rel, data, executable=rel.endswith(".sh") or rel == "hub/server.py")


def fetch_python(v, cache_dir):
    want = PINNED_PYTHON.get(v)
    if not want:
        sys.exit("Python %s is not pinned in PINNED_PYTHON; add its SHA-256 first." % v)
    os.makedirs(cache_dir, exist_ok=True)
    path = os.path.join(cache_dir, "python.%s.nupkg" % v)
    if not os.path.isfile(path):
        url = NUGET_URL.format(v=v)
        print("Downloading", url)
        with urllib.request.urlopen(url, timeout=120) as r:
            data = r.read()
        with open(path + ".part", "wb") as f:
            f.write(data)
        os.replace(path + ".part", path)
    with open(path, "rb") as f:
        data = f.read()
    got = hashlib.sha256(data).hexdigest()
    if got != want:
        os.remove(path)
        sys.exit("SHA-256 mismatch for the Python package (got %s) - refusing to use it." % got)
    return data


def write_python(z, top, nupkg):
    n = 0
    with zipfile.ZipFile(io.BytesIO(nupkg)) as pkg:
        for info in pkg.infolist():
            name = info.filename.replace("\\", "/")
            if not name.startswith("tools/") or name.endswith("/"):
                continue
            rel = name[len("tools/"):]
            if rel.startswith(PY_DROP_PREFIXES) or "/__pycache__/" in rel:
                continue
            add(z, top + "/python/" + rel, pkg.read(info))
            n += 1
    return n


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--no-windows", action="store_true", help="skip the Windows zip with bundled Python")
    ap.add_argument("--python", default=DEFAULT_PYTHON, help="Windows Python version (default %(default)s)")
    ap.add_argument("--out", default=os.path.join(ROOT, "dist"), help="output folder (default dist/)")
    a = ap.parse_args()

    v = version()
    os.makedirs(a.out, exist_ok=True)
    top = "taskbridge"
    apk = find_apk(v)
    if not apk:
        print("Note: no Android APK found (run scripts/build/build_android.py first); the zips will not include it.")

    plain = os.path.join(a.out, "TaskBridge-%s.zip" % v)
    with zipfile.ZipFile(plain, "w") as z:
        write_app(z, top, apk)
    print("Built", plain, "(%.1f MB)" % (os.path.getsize(plain) / 1e6))

    if not a.no_windows:
        nupkg = fetch_python(a.python, os.path.join(a.out, ".cache"))
        win = os.path.join(a.out, "TaskBridge-%s-Windows.zip" % v)
        with zipfile.ZipFile(win, "w") as z:
            write_app(z, top, apk)
            n = write_python(z, top, nupkg)
        print("Built", win, "(%.1f MB, Python %s, %d runtime files)" % (os.path.getsize(win) / 1e6, a.python, n))

    for p in os.listdir(a.out):
        if p.endswith(".zip"):
            with zipfile.ZipFile(os.path.join(a.out, p)) as z:
                bad = z.testzip()
                if bad:
                    sys.exit("corrupt entry %s in %s" % (bad, p))


if __name__ == "__main__":
    main()
