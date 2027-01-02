#!/usr/bin/env python3
"""
Make a release on this PC. Branch main makes stable versions, branch dev makes betas.

  python scripts/build/release.py release         builds every app from the branch you are on and puts it on GitHub
      --python-dir <folder>                       takes the Windows Python from there, without a download
  python scripts/build/release.py set <version>   only writes a version into the files (by hand, for the next one)

Needs Windows, the tools of build_android.py, build_windows.py and build_desktop.py, and the GitHub CLI, signed in.
Only a pushed commit that has passed its tests on GitHub is released.

  stable  VERSION of hub/server.py, or the next free number when that was released already; its own release, v1.9.0
  beta    <the next stable version>-beta.<commits since the last stable one>; always the same release, "beta"
"""
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_release as R  # noqa: E402

ROOT = R.ROOT
DIST = os.path.join(ROOT, "dist")
HOLDERS = {     # file: what stands around the version
    "hub/server.py": r'(?m)(^VERSION = ")[^"]+(")',
    "package.json": r'(?m)(^  "version": ")[^"]+(")',
    "web/sw.js": r"(const CACHE = 'taskbridge-v)[^']+(')",
    "desktop/Directory.Build.props": r"(<Version>)[^<]+(</Version>)",
}


def sh(*cmd):
    r = subprocess.run(cmd, cwd=ROOT, stdout=subprocess.PIPE, text=True)
    if r.returncode:
        sys.exit("FAILED: " + " ".join(cmd))
    return r.stdout.strip()


def next_version(branch, written, tags, commits):
    """written: VERSION in the code; tags: every v* tag; commits: how many since the newest of them."""
    done = sorted(R.version_parts(t[1:])[:3] for t in tags if re.fullmatch(r"v\d+\.\d+\.\d+", t))
    v = R.version_parts(written)[:3]
    if done and v <= done[-1]:
        v = done[-1][:2] + (done[-1][2] + 1,)
    if v[1] > 99 or v[2] > 99:
        sys.exit("%d.%d.%d: the second and third number go up to 99" % v)
    text = "%d.%d.%d" % v
    return text if branch == "main" else "%s-beta.%d" % (text, max(1, min(commits, 998)))


def set_version(v):
    R.version_parts(v)
    for path, where in HOLDERS.items():
        full = os.path.join(ROOT, path)
        with open(full, encoding="utf-8", newline="") as f:
            old = f.read()
        new, n = re.subn(where, lambda m: m.group(1) + v + m.group(2), old)
        if n != 1:
            sys.exit("No version in " + path)
        with open(full, "w", encoding="utf-8", newline="") as f:
            f.write(new)
    print("Version", v)


def notes(v):
    """The first line of this version in CHANGELOG.md."""
    with open(os.path.join(ROOT, "CHANGELOG.md"), encoding="utf-8") as f:
        m = re.search(r"^## %s\b[^\n]*\n+([^#\n][^\n]*)" % re.escape(v.split("-")[0]), f.read(), re.M)
    return m.group(1) if m else ""


def files(v):
    """What people download. A stable version has a page of its own, so its files need no number and links to the latest keep working."""
    n = "-" + v if "-beta." in v else ""
    return {"android": "Task-String%s-Android.apk" % n, "windows": "Task-String%s-Windows-Setup.exe" % n,
            "mac-arm64": "Task-String%s-Mac-Apple-silicon.zip" % n, "mac-x64": "Task-String%s-Mac-Intel.zip" % n}


def built(v):
    return {"android": "TaskBridge-%s.apk" % v, "windows": "TaskBridge-Setup-%s.exe" % v,
            "mac-arm64": "Task-String-%s-Mac-Apple-silicon.zip" % v, "mac-x64": "Task-String-%s-Mac-Intel.zip" % v}


def tag(v):
    return "beta" if "-beta." in v else "v" + v


def write_list():
    """dist/update.json: what the apps look at (hub/updates.py, Updates.cs, Updates.java)."""
    v, info = R.version(), R.release_info()
    out = {"channel": info["channel"], "version": v, "notes": notes(v), "files": {}}
    for kind, name in files(v).items():
        if built(v)[kind] != name:
            shutil.copyfile(os.path.join(DIST, built(v)[kind]), os.path.join(DIST, name))
        with open(os.path.join(DIST, name), "rb") as f:
            data = f.read()
        out["files"][kind] = {"name": name, "url": "%s/download/%s/%s" % (info["base"], tag(v), name), "size": len(data),
                              "sha256": hashlib.sha256(data).hexdigest()}
    with open(os.path.join(DIST, "update.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1)
    print("Listed", ", ".join(files(v).values()))


def publish():
    """Puts the files on GitHub; update.json last, so that no app finds half a release."""
    v = R.version()
    t, paths, head = tag(v), [os.path.join(DIST, n) for n in files(v).values()], sh("git", "rev-parse", "HEAD")
    last = os.path.join(DIST, "update.json")
    there = subprocess.run(["gh", "release", "view", t], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
    if t != "beta":
        # A draft cannot be seen, so the apps find it only when every file is there.
        sh("gh", "release", "create", t, "--draft", "--target", head, "--title", "Task String " + v, "--notes", notes(v) or "New version", *paths, last)
        sh("gh", "release", "edit", t, "--draft=false", "--latest")
    elif not there:
        sh("gh", "release", "create", t, "--prerelease", "--target", head, "--title", "Task String beta", "--notes", "The newest test version: " + v, *paths, last)
    else:
        sh("gh", "release", "upload", t, "--clobber", *paths)
        sh("gh", "release", "upload", t, "--clobber", last)
        sh("gh", "release", "edit", t, "--prerelease", "--notes", "The newest test version: " + v)
        keep = set(files(v).values()) | {"update.json"}
        for name in sh("gh", "release", "view", t, "--json", "assets", "--jq", ".assets[].name").splitlines():
            if name.replace(" ", ".") not in {k.replace(" ", ".") for k in keep}:
                sh("gh", "release", "delete-asset", t, name, "--yes")
    print("Released", v)


def ready():
    """The branch, when what is here is committed, pushed and tested; else it stops."""
    branch = sh("git", "rev-parse", "--abbrev-ref", "HEAD")
    if branch not in ("main", "dev"):
        sys.exit("Releases are made from main or dev, not from " + branch)
    if sh("git", "-c", "core.fileMode=false", "status", "--porcelain"):
        sys.exit("There are changes that are not committed.")
    sh("git", "fetch", "-q", "--tags", "--force", "origin", branch)
    head = sh("git", "rev-parse", "HEAD")
    if head != sh("git", "rev-parse", "FETCH_HEAD"):
        sys.exit("This is not what is on GitHub. Push or pull first.")
    runs = json.loads(sh("gh", "run", "list", "--workflow", "ci.yml", "--commit", head, "--limit", "1", "--json", "status,conclusion"))
    if not runs or runs[0]["conclusion"] != "success":
        sys.exit("GitHub has not passed the tests of this commit: " + (runs[0]["conclusion"] or runs[0]["status"] if runs else "no run yet"))
    return branch


def release(python_dir):
    branch = ready()
    tags = sh("git", "tag", "--list", "v*").split()
    done = sorted((t for t in tags if re.fullmatch(r"v\d+\.\d+\.\d+", t)), key=lambda t: R.version_parts(t[1:]))
    commits = int(sh("git", "rev-list", "--count", (done[-1] + ".." if done else "") + "HEAD"))
    v, old = next_version(branch, R.version(), tags, commits), {}
    for path in HOLDERS:
        with open(os.path.join(ROOT, path), "rb") as f:
            old[path] = f.read()
    try:
        set_version(v)
        for script in (["build_android.py"], ["build_windows.py"] + (["--python-dir", python_dir] if python_dir else []), ["build_desktop.py", "mac"]):
            if subprocess.run([sys.executable, os.path.join(HERE, script[0])] + script[1:], cwd=ROOT).returncode:
                sys.exit("Nothing was released.")
        write_list()
        publish()
    finally:        # the number of a release is not kept in the code, and its files are on GitHub
        for path, data in old.items():
            with open(os.path.join(ROOT, path), "wb") as f:
                f.write(data)
        for name in set(files(v).values()) | set(built(v).values()) | {"update.json"}:
            if os.path.isfile(os.path.join(DIST, name)):
                os.remove(os.path.join(DIST, name))


def main():
    what = sys.argv[1] if len(sys.argv) > 1 else ""
    if what == "release" and (len(sys.argv) == 2 or len(sys.argv) == 4 and sys.argv[2] == "--python-dir"):
        release(sys.argv[3] if len(sys.argv) == 4 else None)
    elif what == "set" and len(sys.argv) == 3:
        set_version(sys.argv[2])
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
