#!/usr/bin/env python3
"""
Build the TaskBridge Android app (APK) without Gradle.

  python3 scripts/build/build_android.py           build android/build/TaskBridge.apk (+ dist/TaskBridge-<version>.apk)
  python3 scripts/build/build_android.py --check   only check that the tools are installed
  python3 scripts/build/build_android.py --test    run the JVM tests of the app's logic (tests/android/)

Tools (Ubuntu/Debian):  sudo apt-get install android-sdk-platform-23 aapt dalvik-exchange zipalign apksigner
plus a JDK (javac, keytool). Or, on any system, an Android SDK with build-tools and a platform, and
ANDROID_SDK_ROOT pointing at it. Pipeline: aapt (resources + manifest) -> javac (Java 8 bytecode against the
android.jar) -> dx or d8 (dex) -> zipalign -> apksigner (v1 + v2 signatures).

The app targets Android 14 (targetSdk 34) and runs on Android 6.0+ (minSdk 23). Newer APIs
(notification channels) are reached through reflection, so the API 23 platform is enough to build.

Signing: android/signing/release.jks with its password in android/signing/release.properties. Both are
created on the first build and are NOT committed (see .gitignore). Keep them safe: Android only installs
an update over an existing app if it is signed with the same key.
"""

import argparse
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_release as R  # noqa: E402
ANDROID = os.path.join(ROOT, "android")
BUILD = os.path.join(ANDROID, "build")
SIGNING = os.path.join(ANDROID, "signing")
SDK = os.environ.get("ANDROID_SDK_ROOT") or os.environ.get("ANDROID_HOME") or ""


def newest(*parts):
    """The newest version folder inside the SDK, e.g. build-tools/36.0.0."""
    top = os.path.join(SDK, *parts)
    names = [n for n in os.listdir(top) if re.search(r"\d", n)] if SDK and os.path.isdir(top) else []
    return os.path.join(top, max(names, key=lambda n: [int(x) for x in re.findall(r"\d+", n)])) if names else ""


BUILD_TOOLS = newest("build-tools")
PLATFORM_JAR = os.environ.get("ANDROID_JAR") or (os.path.join(newest("platforms"), "android.jar") if newest("platforms")
                                                else "/usr/lib/android-sdk/platforms/android-23/android.jar")
MIN_SDK = 23
TARGET_SDK = 34
TOOLS = {"aapt": "aapt", "dx": "dalvik-exchange", "zipalign": "zipalign", "apksigner": "apksigner",
         "javac": "javac", "keytool": "keytool"}
WEB_SKIP = {"sw.js", "phone.html", "phone.js"}  # not used inside the app
# org.json for the JVM tests (Android has its own copy built in; this one is only for tests/android/)
ORG_JSON_URL = "https://repo1.maven.org/maven2/org/json/json/20240303/json-20240303.jar"
ORG_JSON_SHA256 = "3cf6cd6892e32e2b4c1c39e0f52f5248a2f5b37646fdfbb79a66b46b618414ed"


def run(cmd, cwd=None):
    r = subprocess.run(cmd, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    out = "\n".join(l for l in r.stdout.splitlines() if not l.startswith("Picked up "))
    if r.returncode != 0:
        sys.exit("FAILED: %s\n%s" % (" ".join(cmd), out))
    return out


def tool(name):
    path = shutil.which("d8" if name == "dx" else TOOLS[name], path=BUILD_TOOLS) if BUILD_TOOLS else None
    path = path or shutil.which(TOOLS[name])
    if not path:
        sys.exit("Missing tool: %s. See the top of this script for what to install." % TOOLS[name])
    return path


def version():
    v = R.version()
    return v, R.version_code(v)


def ensure_keystore():
    ks = os.path.join(SIGNING, "release.jks")
    props = os.path.join(SIGNING, "release.properties")
    if os.path.isfile(ks) and os.path.isfile(props):
        with open(props) as f:
            vals = dict(l.strip().split("=", 1) for l in f if "=" in l)
        return ks, vals["password"], vals.get("alias", "taskbridge")
    os.makedirs(SIGNING, exist_ok=True)
    pw = secrets.token_urlsafe(24)
    run([tool("keytool"), "-genkeypair", "-keystore", ks, "-storetype", "PKCS12", "-storepass", pw, "-keypass", pw,
         "-alias", "taskbridge", "-keyalg", "RSA", "-keysize", "3072", "-validity", "10950",
         "-dname", "CN=TaskBridge, O=TaskBridge"])
    with open(props, "w") as f:
        f.write("# Password for release.jks. Keep this folder private and backed up.\npassword=%s\nalias=taskbridge\n" % pw)
    try:
        os.chmod(props, 0o600)
        os.chmod(ks, 0o600)
    except OSError:
        pass
    print("Created a new signing key in android/signing/ - back it up; updates need the same key.")
    return ks, pw, "taskbridge"


def org_json():
    cache = os.path.join(ROOT, "dist", ".cache")
    jar = os.path.join(cache, os.path.basename(ORG_JSON_URL))
    if not os.path.isfile(jar):
        os.makedirs(cache, exist_ok=True)
        print("Downloading", ORG_JSON_URL)
        with urllib.request.urlopen(ORG_JSON_URL, timeout=60) as r:
            data = r.read()
        if hashlib.sha256(data).hexdigest() != ORG_JSON_SHA256:
            sys.exit("org.json download does not match the expected SHA-256")
        with open(jar, "wb") as f:
            f.write(data)
    return jar


# TinyASR: the voice model inside the app (English, Spanish, Italian, Portuguese). Its files keep other names in the
# app, because aapt unpacks *.gz. Always this exact version: a file that differs is refused.
VOICE_URL = "https://raw.githubusercontent.com/dkaraush/tinyasr/c2e03f26442ab2e4b9e14c3919a85eede2f86d84/"
VOICE = {
    "asr.wasm": ("web/tinyasr.wasm", "feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7"),
    "asr-relaxed.wasm": ("web/tinyasr-relaxed.wasm", "02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d"),
    "vad.bin": ("models/silero_vad.onnx.gz", "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13"),
    "model.bin": ("models/en-es-it-pt.tzf.gz", "7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20"),
    "LICENSE.txt": ("LICENSE", "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30"),
}


def voice(dst):
    """Put the voice model into the app; download what is not in android/voice/ yet."""
    here = os.path.join(ANDROID, "voice")
    os.makedirs(here, exist_ok=True)
    for name, (path, sha) in VOICE.items():
        f = os.path.join(here, name)
        if not os.path.isfile(f):
            print("Downloading", VOICE_URL + path)
            with urllib.request.urlopen(VOICE_URL + path, timeout=300) as r, open(f + ".part", "wb") as o:
                shutil.copyfileobj(r, o)
            os.replace(f + ".part", f)
        with open(f, "rb") as i:
            if hashlib.sha256(i.read()).hexdigest() != sha:
                sys.exit("%s does not match the expected SHA-256; delete it and build again" % f)
    shutil.copytree(here, dst, ignore=lambda d, names: [n for n in names if n not in VOICE])


def compile_tests(out):
    """Compile the app's pure-Java logic with tests/android/*.java into `out`. Returns the class path."""
    jar = org_json()
    src = os.path.join(ANDROID, "src", "app", "taskbridge", "android")
    tests = os.path.join(ROOT, "tests", "android")
    files = [os.path.join(src, f + ".java") for f in ("Brief", "Net", "Store", "Finder", "PairSession", "Nearby", "Repeat", "Reminders", "Versions")]
    files += [os.path.join(tests, f) for f in sorted(os.listdir(tests)) if f.endswith(".java")]
    # android.jar only satisfies the compiler; the tested methods do not touch Android.
    run([tool("javac"), "-encoding", "UTF-8", "-cp", os.pathsep.join([jar, PLATFORM_JAR]), "-d", out] + files)
    return os.pathsep.join([out, jar, PLATFORM_JAR])


def test():
    """Run the app's logic tests on this JVM. (tests/nearby_live.py runs the ones that need a hub.)"""
    with tempfile.TemporaryDirectory() as out:
        cp = compile_tests(out)
        for name in ("BriefTest", "ReminderTest", "UpdatesTest"):
            r = subprocess.run(["java", "-cp", cp, "app.taskbridge.android." + name, os.path.join(ROOT, "tests", "repeat.json")],
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            print("\n".join(l for l in r.stdout.splitlines() if not l.startswith("Picked up ")))
            if r.returncode != 0:
                sys.exit(1)


def main():
    ap = argparse.ArgumentParser(description="Build the TaskBridge APK")
    ap.add_argument("--check", action="store_true", help="only check the tools")
    ap.add_argument("--test", action="store_true", help="run the JVM tests of the app's logic")
    a = ap.parse_args()
    if a.test:
        tool("javac")
        if not os.path.isfile(PLATFORM_JAR):
            sys.exit("Missing %s (apt-get install android-sdk-platform-23, or set ANDROID_JAR)" % PLATFORM_JAR)
        test()
        return
    for t in TOOLS:
        tool(t)
    if not os.path.isfile(PLATFORM_JAR):
        sys.exit("Missing %s (apt-get install android-sdk-platform-23, or set ANDROID_JAR)" % PLATFORM_JAR)
    if a.check:
        print("All Android build tools found.")
        return

    ver, code = version()
    shutil.rmtree(BUILD, ignore_errors=True)
    gen, classes, assets = (os.path.join(BUILD, d) for d in ("gen", "classes", "assets"))
    for d in (gen, classes, assets):
        os.makedirs(d)

    # 1. the web app, exactly as the PC serves it
    src_web = os.path.join(ROOT, "web")
    dst_web = os.path.join(assets, "web")
    shutil.copytree(src_web, dst_web, ignore=lambda d, names: [n for n in names if n in WEB_SKIP and d == src_web])

    voice(os.path.join(dst_web, "voice"))
    if R.release_info():
        with open(os.path.join(assets, "release.json"), "w", encoding="utf-8") as f:
            json.dump(R.release_info(), f)

    # 2. resources + manifest -> R.java and the base APK
    unsigned = os.path.join(BUILD, "unsigned.apk")
    run([tool("aapt"), "package", "-f", "-m", "-J", gen, "-M", os.path.join(ANDROID, "AndroidManifest.xml"),
         "-S", os.path.join(ANDROID, "res"), "-A", assets, "-I", PLATFORM_JAR,
         "--min-sdk-version", str(MIN_SDK), "--target-sdk-version", str(TARGET_SDK),
         "--version-code", str(code), "--version-name", ver, "-F", unsigned])

    # 3. Java -> classes -> classes.dex
    sources = [os.path.join(d, f) for top in (os.path.join(ANDROID, "src"), gen)
               for d, _, fs in os.walk(top) for f in fs if f.endswith(".java")]
    run([tool("javac"), "-source", "8", "-target", "8", "-bootclasspath", PLATFORM_JAR, "-encoding", "UTF-8",
         "-Xlint:all,-options,-deprecation", "-Werror", "-d", classes] + sorted(sources))
    if BUILD_TOOLS:
        compiled = [os.path.join(d, f) for d, _, fs in os.walk(classes) for f in fs if f.endswith(".class")]
        run([tool("dx"), "--release", "--min-api", str(MIN_SDK), "--lib", PLATFORM_JAR, "--output", BUILD] + sorted(compiled))
    else:
        run([tool("dx"), "--dex", "--min-sdk-version=%d" % MIN_SDK, "--output=" + os.path.join(BUILD, "classes.dex"), classes])
    with zipfile.ZipFile(unsigned, "a", zipfile.ZIP_DEFLATED) as z:
        z.write(os.path.join(BUILD, "classes.dex"), "classes.dex")

    # 4. align + sign
    aligned = os.path.join(BUILD, "aligned.apk")
    run([tool("zipalign"), "-f", "-p", "4", unsigned, aligned])
    ks, pw, alias = ensure_keystore()
    apk = os.path.join(BUILD, "TaskBridge.apk")
    run([tool("apksigner"), "sign", "--ks", ks, "--ks-pass", "pass:" + pw, "--ks-key-alias", alias,
         "--min-sdk-version", str(MIN_SDK), "--out", apk, aligned])
    info = run([tool("apksigner"), "verify", "--verbose", apk])
    if "Verifies" not in info:
        sys.exit("Signature check failed:\n" + info)
    os.makedirs(os.path.join(ROOT, "dist"), exist_ok=True)
    out = os.path.join(ROOT, "dist", "TaskBridge-%s.apk" % ver)
    shutil.copyfile(apk, out)
    for f in ("unsigned.apk", "aligned.apk"):
        os.remove(os.path.join(BUILD, f))
    print("Built %s (%.1f MB, version %s / %d, minSdk %d, targetSdk %d)" % (
        out, os.path.getsize(out) / 1e6, ver, code, MIN_SDK, TARGET_SDK))


if __name__ == "__main__":
    main()
