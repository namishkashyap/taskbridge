#!/usr/bin/env python3
"""
Build the Windows installer: dist/TaskBridge-Setup-<version>.exe

  python3 scripts/build/build_windows.py            launcher + installer (includes the Android APK if it is built)
  python3 scripts/build/build_windows.py --no-apk   leave the APK out
  python3 scripts/build/build_windows.py --python-dir <folder>   take the Windows Python from a folder, without a download

Needs (Ubuntu/Debian):  sudo apt-get install nsis gcc-mingw-w64-x86-64 binutils-mingw-w64-x86-64
On Windows, install NSIS and MinGW-w64 (e.g. from MSYS2) and run the same command with python.

What goes in (installed to %LOCALAPPDATA%\\Programs\\TaskBridge):
  TaskBridge.exe        small launcher (packaging/windows/launcher.c), starts the hub without a console window
  app\\                 the Windows app (desktop/Windows; built on Windows with the .NET 10 SDK, else left out)
  hub\\, web\\, docs\\     the app
  python\\               Python for Windows from the official NuGet package (pinned SHA-256, see build_release.py)
  android\\TaskBridge.apk the Android app, offered to phones by the PC's setup page (build it first with build_android.py)
  installed             marker: this copy keeps its data in %APPDATA%\\TaskBridge
"""

import argparse
import io
import json
import os
import shutil
import subprocess
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PKG = os.path.join(ROOT, "packaging", "windows")
sys.path.insert(0, HERE)
import build_desktop  # noqa: E402
import build_release as R  # noqa: E402  (shares the version, file list rules and the pinned Python)

APP_ITEMS = ["hub", "web", "docs", "README.md", "LICENSE", "CHANGELOG.md", "THIRD_PARTY_NOTICES.md"]
TOOLS = {"cc": "x86_64-w64-mingw32-gcc", "windres": "x86_64-w64-mingw32-windres", "makensis": "makensis"}


def tool(name):
    path = shutil.which(TOOLS[name])
    if not path and name == "windres" and os.name == "nt":      # some MinGW builds (WinLibs) have only the short name
        path = shutil.which("windres")
    nsis = r"C:\Program Files (x86)\NSIS\makensis.exe"
    if not path and name == "makensis" and os.path.isfile(nsis):
        path = nsis
    if not path:
        sys.exit("Missing %s. See the top of this script for what to install." % TOOLS[name])
    return path


def run(cmd, cwd=None):
    r = subprocess.run(cmd, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    if r.returncode != 0:
        sys.exit("FAILED: %s\n%s" % (" ".join(cmd), r.stdout))
    return r.stdout


def copy_app(stage):
    for item in APP_ITEMS:
        src = os.path.join(ROOT, item)
        dst = os.path.join(stage, item)
        if os.path.isdir(src):
            shutil.copytree(src, dst, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", ".DS_Store", "Thumbs.db"))
        else:
            shutil.copyfile(src, dst)


def copy_python_dir(stage, src):
    shutil.copytree(src, os.path.join(stage, "python"), ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
    if not os.path.isfile(os.path.join(stage, "python", "pythonw.exe")):
        sys.exit("No pythonw.exe in " + src)
    return sum(len(f) for _, _, f in os.walk(os.path.join(stage, "python")))


def copy_python(stage, nupkg):
    n = 0
    with zipfile.ZipFile(io.BytesIO(nupkg)) as pkg:
        for info in pkg.infolist():
            name = info.filename.replace("\\", "/")
            if not name.startswith("tools/") or name.endswith("/"):
                continue
            rel = name[len("tools/"):]
            if rel.startswith(R.PY_DROP_PREFIXES) or "/__pycache__/" in rel:
                continue
            out = os.path.join(stage, "python", *rel.split("/"))
            os.makedirs(os.path.dirname(out), exist_ok=True)
            with open(out, "wb") as f:
                f.write(pkg.read(info))
            n += 1
    if not os.path.isfile(os.path.join(stage, "python", "pythonw.exe")):
        sys.exit("The Python package has no pythonw.exe")
    return n


def build_launcher(work, version):
    nums = [str(n) for n in R.version_parts(version)[:3]]
    rc = open(os.path.join(PKG, "launcher.rc.in"), encoding="utf-8").read()
    rc = (rc.replace("@ICON@", os.path.join(ROOT, "web", "icons", "taskbridge.ico").replace("\\", "/"))
            .replace("@MANIFEST@", os.path.join(PKG, "TaskBridge.exe.manifest").replace("\\", "/"))
            .replace("@VERSION_COMMAS@", ",".join(nums)).replace("@VERSION@", version))
    rc_path = os.path.join(work, "launcher.rc")
    with open(rc_path, "w", encoding="utf-8") as f:
        f.write(rc)
    res = os.path.join(work, "launcher-res.o")
    run([tool("windres"), rc_path, "-O", "coff", "-o", res])
    exe = os.path.join(work, "TaskBridge.exe")
    run([tool("cc"), "-O2", "-s", "-Wall", "-Wextra", "-Werror", "-municode", "-mwindows",
         os.path.join(PKG, "launcher.c"), res, "-o", exe, "-lshell32"])
    return exe


def find_apk(version):
    for p in (os.path.join(ROOT, "dist", "TaskBridge-%s.apk" % version),
              os.path.join(ROOT, "android", "build", "TaskBridge.apk")):
        if os.path.isfile(p):
            return p
    return None


def main():
    ap = argparse.ArgumentParser(description="Build the TaskBridge Windows installer")
    ap.add_argument("--no-apk", action="store_true", help="do not include the Android app")
    ap.add_argument("--python", default=R.DEFAULT_PYTHON, help="Windows Python version (default %(default)s)")
    ap.add_argument("--python-dir", help="a folder with Windows Python, in place of the download")
    ap.add_argument("--out", default=os.path.join(ROOT, "dist"), help="output folder (default dist/)")
    a = ap.parse_args()
    for t in TOOLS:
        tool(t)

    version = R.version()
    nums = [str(n) for n in R.version_parts(version)[:3]]
    work = os.path.join(a.out, ".windows-build")
    stage = os.path.join(work, "TaskBridge")
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(stage)

    copy_app(stage)
    if a.python_dir:
        n = copy_python_dir(stage, a.python_dir)
    else:
        n = copy_python(stage, R.fetch_python(a.python, os.path.join(a.out, ".cache")))
    if os.name == "nt" and shutil.which("dotnet"):
        build_desktop.build_windows_app(os.path.join(stage, "app"))
    else:
        print("Note: the Windows app is left out (it needs Windows and the .NET SDK); Task String opens as a page.")
    shutil.copyfile(build_launcher(work, version), os.path.join(stage, "TaskBridge.exe"))
    with open(os.path.join(stage, "installed"), "w", newline="\r\n") as f:
        f.write("This copy of TaskBridge was installed by the Windows installer.\n"
                "Your tasks and settings are kept in %APPDATA%\\TaskBridge.\n")
    if R.release_info():
        with open(os.path.join(stage, "release.json"), "w", encoding="utf-8") as f:
            json.dump(R.release_info(), f)
    apk = None if a.no_apk else find_apk(version)
    if apk:
        os.makedirs(os.path.join(stage, "android"))
        shutil.copyfile(apk, os.path.join(stage, "android", "TaskBridge.apk"))
    elif not a.no_apk:
        print("Note: no Android APK found (run scripts/build/build_android.py first); building without it.")

    out = os.path.join(a.out, "TaskBridge-Setup-%s.exe" % version)
    run([tool("makensis"), "-V2", "-INPUTCHARSET", "UTF8",
         "-DVERSION=" + version, "-DVERSION4=" + ".".join(nums + ["0"]),
         "-DSRC=" + stage, "-DPKGDIR=" + PKG, "-DOUTFILE=" + out] + (["-DX86"] if os.name == "nt" else []) + [os.path.join(PKG, "installer.nsi")])
    shutil.rmtree(work, ignore_errors=True)
    print("Built %s (%.1f MB, Python %s with %d files%s)" % (
        out, os.path.getsize(out) / 1e6, a.python if not a.python_dir else "from a folder", n, ", Android app included" if apk else ""))


if __name__ == "__main__":
    main()
