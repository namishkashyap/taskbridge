#!/usr/bin/env python3
"""
Build the desktop apps (desktop/). Needs the .NET 10 SDK; any system can build the Mac app, only Windows the Windows app.

  python3 scripts/build/build_desktop.py mac       dist/Task-String-<version>-Mac-Apple-silicon.zip and ...-Mac-Intel.zip
  python3 scripts/build/build_desktop.py windows   dist/windows-app/, which build_windows.py puts into the installer as app\\

The Mac app is not signed with an Apple developer account, so macOS asks before it opens it the first time;
"Read me first.txt" in the zip says what to do.
"""

import argparse
import json
import os
import plistlib
import shutil
import subprocess
import sys
import time
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import build_release as R  # noqa: E402

MACS = {"osx-arm64": "Apple-silicon", "osx-x64": "Intel"}
READ_ME = """Task String {v} for Mac ({chip})

1. Move "Task String" into your Applications folder.
2. Open the Terminal app, paste this line and press Return:

   xattr -cr "/Applications/Task String.app"

   It tells macOS that you trust this app. It is needed once, because the app is not registered with Apple.
3. Open Task String. If macOS asks, allow it to find devices on your local network and to accept connections:
   that is how your phone reaches it.

Needs macOS 14 or newer. Your tasks are kept in ~/Library/Application Support/TaskBridge.
"""


def publish(project, rid, out):
    shutil.rmtree(out, ignore_errors=True)
    r = subprocess.run(["dotnet", "publish", os.path.join(ROOT, "desktop", project), "-c", "Release", "-r", rid, "--self-contained",
                        "-o", out, "-nologo", "-v", "q"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    if r.returncode != 0:
        sys.exit("FAILED: dotnet publish %s\n%s" % (project, r.stdout))
    for name in os.listdir(out):
        if name.endswith(".pdb"):
            os.remove(os.path.join(out, name))


def build_windows_app(out):
    if os.name != "nt":
        sys.exit("The Windows app can only be built on Windows.")
    publish("Windows", "win-x64", out)
    return out


def build_mac(rid, out_dir, apk):
    v, chip = R.version(), MACS[rid]
    work = os.path.join(out_dir, ".mac-" + rid)
    publish("Mac", rid, work)
    target = os.path.join(out_dir, "Task-String-%s-Mac-%s.zip" % (v, chip))
    app = "Task String.app/Contents/"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        def add(name, data, run=False):
            i = zipfile.ZipInfo(name, time.localtime()[:6])
            i.create_system = 3                                     # Unix, so that the Mac keeps "may be run"
            i.external_attr = (0o100755 if run else 0o100644) << 16
            i.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(i, data)

        def add_file(name, path, run=False):
            with open(path, "rb") as f:
                add(name, f.read(), run)

        add("Read me first.txt", READ_ME.format(v=v, chip=chip.replace("-", " ")))
        add(app + "Info.plist", plistlib.dumps({
            "CFBundleName": "Task String", "CFBundleDisplayName": "Task String", "CFBundleIdentifier": "app.taskstring.mac",
            "CFBundleExecutable": "TaskString", "CFBundleIconFile": "TaskString", "CFBundlePackageType": "APPL",
            "CFBundleShortVersionString": "%d.%d.%d" % R.version_parts(v)[:3], "CFBundleVersion": "%d.%d.%d" % R.version_parts(v)[:3], "CFBundleInfoDictionaryVersion": "6.0",
            "LSMinimumSystemVersion": "14.0", "LSApplicationCategoryType": "public.app-category.productivity", "NSHighResolutionCapable": True,
            "NSLocalNetworkUsageDescription": "Your phone finds this Mac and syncs your tasks over your own Wi-Fi.",
        }))
        add(app + "PkgInfo", "APPL????")
        add_file(app + "Resources/TaskString.icns", os.path.join(ROOT, "desktop", "Mac", "TaskString.icns"))
        for name in ("LICENSE", "THIRD_PARTY_NOTICES.md"):
            add_file(app + "Resources/" + name, os.path.join(ROOT, name))
        if R.release_info():        # where new versions come from
            add(app + "Resources/release.json", json.dumps(R.release_info()).encode())
        if apk:
            add_file(app + "Resources/TaskBridge.apk", apk)
        for base, where in ((work, "MacOS/"), (os.path.join(ROOT, "web"), "Resources/web/")):
            for d, dirs, files in os.walk(base):
                dirs.sort()
                for name in sorted(files):
                    path = os.path.join(d, name)
                    add_file(app + where + os.path.relpath(path, base).replace(os.sep, "/"), path,
                             where == "MacOS/" and (name in ("TaskString", "createdump") or name.endswith(".dylib")))
    shutil.rmtree(work, ignore_errors=True)
    print("Built %s (%.1f MB%s)" % (target, os.path.getsize(target) / 1e6, ", Android app included" if apk else ""))
    return target


def main():
    ap = argparse.ArgumentParser(description="Build the desktop apps")
    ap.add_argument("what", choices=["mac", "windows"])
    ap.add_argument("--chip", choices=sorted(MACS), help="only for this kind of Mac")
    ap.add_argument("--no-apk", action="store_true", help="do not include the Android app")
    ap.add_argument("--out", default=os.path.join(ROOT, "dist"))
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    if a.what == "windows":
        print("Built " + build_windows_app(os.path.join(a.out, "windows-app")))
        return
    import build_windows as W
    for rid in [a.chip] if a.chip else MACS:
        build_mac(rid, a.out, None if a.no_apk else W.find_apk(R.version()))


if __name__ == "__main__":
    main()
