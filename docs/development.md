# Development

## Prerequisites

| Tool | Version | For |
|---|---|---|
| Python | 3.8+ | Running the hub and its tests; the build scripts |
| Node.js | 18+ | Parser tests and the end-to-end tests |
| Playwright + Chromium | see `package.json` | End-to-end tests only |
| JDK | 8+ (tested with 21) | Android app: building it and its logic tests |
| Android build tools | Ubuntu/Debian: `sudo apt-get install android-sdk-platform-23 aapt dalvik-exchange zipalign apksigner` | Android app |
| .NET SDK | 10 | The desktop apps: the Windows app builds on Windows, the Mac app anywhere |
| NSIS 3 + MinGW-w64 | Ubuntu/Debian: `sudo apt-get install nsis gcc-mingw-w64-x86-64 binutils-mingw-w64-x86-64` | Windows installer and launcher |

No build step for the app itself: the hub is one Python file, and the app is plain HTML, CSS and JavaScript (no framework, no bundler). Only the Android app, the desktop apps and the Windows installer are built.

## Run from source

```bash
git clone <your-repo-url> taskbridge
cd taskbridge
python3 hub/server.py --open
```

The hub serves `web/` directly, so edit a file and reload the page. The service worker caches the app shell; after editing on a phone, reload twice or bump `CACHE` in `web/sw.js`.

To keep your real tasks separate while developing, use another data folder and ports:

```bash
mkdir -p /tmp/tb-dev && echo '{"httpPort": 9765, "httpsPort": 9766, "openOnSignIn": "never"}' > /tmp/tb-dev/config.json
TASKBRIDGE_DATA=/tmp/tb-dev python3 hub/server.py
```

## Repository layout

```
hub/server.py                 hub (sync API, static files, HTTPS + certificate authority, auto-open, brief)
desktop/                      Windows and Mac apps (see "The desktop apps" in architecture.md)
hub/nearby.py                 finding phones (UDP) and pairing by pressing Connect on both
hub/winui.py                  Windows: icon near the clock, notifications, firewall check and rule
web/
  index.html, style.css       app shell and styles
  free.js                     free time, where a task fits, and the waves
  look.js                     designs, themes and the colours made from them
  app.js                      state, rendering, sync engine, voice input, settings
  voice.js                    voice notes in the Android app: microphone, when to stop, text to task
  voice-worker.js             runs the voice model (TinyASR, WebAssembly) away from the page
  voice-audio.js              the microphone's sound as 16 kHz mono
  parser.js                   natural-language task parser (browser + Node)
  sw.js                       service worker (offline cache)
  phone.html, phone.js        phone setup page
  icons/                      app icons (SVG source + PNG/ICO renders)
  vendor/qrcode.js            QR code generator (MIT, third party)
android/
  AndroidManifest.xml         package app.taskbridge.android, permissions, activity, receivers, widget
  res/                        strings, theme (light/dark), widget layout, icons
  src/app/taskbridge/android/
    MainActivity.java         WebView, serves assets/web, pairing links, voice, read-aloud, back button
    Bridge.java               window.TaskBridgeAndroid (called by web/app.js)
    Net.java                  HTTPS with the pinned CA, pairing, home-network address check
    Finder.java               looks for PCs on the Wi-Fi (plain Java, tested against a real hub)
    PairSession.java          one "Connect on both" conversation with a PC (plain Java)
    Nearby.java               looks for PCs while the app is open; finds a known PC again
    Reminders.java            which reminders are due and when (plain Java, tested)
    Repeat.java               the next day of a repeating task (plain Java, same cases as parser.js)
    SyncJob.java              background sync, "a PC is available" notification
    Assets.java               serves the bundled web/ files with a strict CSP
    Store.java                settings + task snapshot
    Brief.java                today's summary, merge, next brief time (plain Java, unit-tested)
    Alarms.java, BriefReceiver.java   morning-brief alarm and notification, re-scheduling
    TodayWidget.java          home-screen widget
packaging/windows/
  installer.nsi               NSIS installer (per user, components, firewall rule, uninstaller)
  launcher.c                  TaskBridge.exe (runs python\pythonw.exe hub\server.py, no console)
  launcher.rc.in, TaskBridge.exe.manifest, wizard.bmp
scripts/
  windows/install.ps1         zip download: auto-start, unlock/wake task, shortcuts
  windows/uninstall.ps1
  macos/install.sh            LaunchAgent
  linux/install.sh            XDG autostart + menu entry
  build/build_android.py      builds and signs the APK, fetches the voice model once into android/voice/ (and runs its JVM tests with --test)
  build/build_brand.py        draws the logos and every icon
  build/build_windows.py      builds TaskBridge.exe and the installer
  build/build_release.py      builds the download zips into dist/
tests/
  parser.test.js              parser cases (Node, no dependencies)
  free.test.js                free time and where a task fits (Node, no dependencies)
  voice.test.js               spoken notes to tasks (Node, no dependencies)
  look.test.js                every theme can be read (Node, no dependencies)
  page.test.js                designs, calendar and two devices in a real Chrome or Edge, against a real hub (Node 22+)
  test_hub.py                 hub unit/integration tests (unittest, no dependencies)
  android/BriefTest.java      Android app logic on a normal JVM
  android/NearbyTest.java     the app's discovery and pairing code (run by nearby_live.py)
  nearby_live.py              starts a real hub and runs NearbyTest against it
  e2e/sync.e2e.js             PC + phone browsers syncing through a real hub (Playwright)
  e2e/android-bridge.e2e.js   the Android app's page, with a stand-in for the Java bridge, against a real hub
docs/                         documentation
.github/                      CI workflow, issue and PR templates
```

## Tests

```bash
npm test                                   # parser + hub tests (same as the two lines below)
node tests/parser.test.js
python3 -m unittest discover -s tests -v

dotnet run --project desktop/Tests         # desktop apps: phrases, lists, repeats, two apps and a hub; -- <command> tries another hub
python3 tests/hubs.py                      # both hubs answer alike (needs the .NET SDK)

python3 scripts/build/build_android.py --test   # Android app logic (downloads org.json once, SHA-256 pinned)
python3 tests/nearby_live.py                    # the app's discovery and pairing code against a real hub

npm install                                # once: installs Playwright
npx playwright install chromium            # once, if no Chromium is installed
npm run test:e2e                           # both end-to-end tests
```

| Suite | Covers |
|---|---|
| `parser.test.js` | 40 phrases: dates, times, parts of day, priority, "starting now", filler removal, false positives ("Movie night", "Log in") |
| `test_hub.py` | Auth and ping, last-writer-wins, incremental pull, deterministic tie-break, epoch change, input cleaning, `/api/pairinfo` local-only + DNS-rebinding check, static files and path traversal, manifest pairing, config validation, rate limiting, brief text, backup restore, shutdown (key + this PC only), Android pairing link, APK download, installed-copy data folder, chunked bodies, clean 401 for refused requests, connecting without a code (either side first, declined, device in between, limits), discovery reply, PC-only routes, firewall rules (and that the installer uses the same command) |
| `android/BriefTest.java` | Brief counts, order and text; merge (newest wins, device tie-break); next brief time incl. the 3-hour catch-up; home-network address check |
| `nearby_live.py` | The real `Finder.java` and `PairSession.java` against a real hub over UDP and TLS: found by asking and by address, same number on both, no code before both agreed, declined, wrong certificate, blocked PC |
| `e2e/sync.e2e.js` | Starts a hub on free ports with a temporary data folder, then: PC auto-pairs; natural-language add; wrong code is refused and sees nothing; phone pairs via link; phone → PC; done on PC → phone; phone offline queue and catch-up; hub's final state |
| `e2e/android-bridge.e2e.js` | Loads the bundled page at `https://appassets.androidplatform.net/` with the app's CSP and a Node stand-in for the Java bridge that pins the CA like `Net.java`: offline use before pairing; wrong code refused; typed pairing; voice; widget snapshot and brief time; read-aloud, notification toggle, back button; PC → app on resume; pairing link incl. a wrong fingerprint; phone and PC finding each other, Connect on both; new PC address; no network requests or CSP errors from the page |

Set `PYTHON` to run the end-to-end tests against another Python, for example the bundled Windows one under Wine.

The end-to-end test uses `127.0.0.2` as the phone's address, which works on Linux and Windows. CI runs all three suites on every push and pull request (`.github/workflows/ci.yml`).

Manual checks still worth doing before a release: the Windows installer on a real PC (sign-in, unlock, wake, firewall prompt), the APK on a real Android phone (install, pairing link, widget, morning notification, voice), the macOS LaunchAgent, certificate install on an iPhone, and voice input.

### Testing the APK without a phone

Versions 1.1.1 and 1.2.0 were tested on Android-x86 9.0 (from SourceForge) under QEMU, which needs no KVM, only patience (first boot about 10 minutes):

1. Make an ext4 disk image holding `system.sfs`, `ramdisk.img` and an empty `data/` folder from the ISO (`mkfs.ext4 -d`), so the phone's data survives restarts.
2. Boot with `-kernel kernel -initrd initrd.img -append "root=/dev/ram0 SRC= DATA= androidboot.selinux=permissive console=ttyS0 HWACCEL=0 DPI=320"`, `-device virtio-vga,xres=720,yres=1280` for a phone-shaped screen, and `-netdev user,net=192.168.76.0/24,host=192.168.76.2,hostfwd=tcp:127.0.0.1:5555-:5555`. The serial console is a root shell.
3. Let the hub see `192.168.76.2` as its address (e.g. an `/etc/hosts` entry for the host name), so its certificate covers the address the emulated phone uses; QEMU forwards that address to the host.
4. Turn on Wi-Fi in Android (it appears as "VirtWifi"), set `service.adb.tcp.port` to 5555, and `adb connect 127.0.0.1:5555`.
5. userdebug builds expose every WebView to DevTools: `adb forward tcp:9223 localabstract:webview_devtools_remote_<pid>` lets you read the app's page and its errors.

QEMU's user network answers the app's broadcast from `127.0.0.1`, which Android drops, so there the app finds the PC by trying addresses. To test the broadcast path, forward a UDP port to the phone (`hostfwd_add udp:127.0.0.1:18767-:8767` in the QEMU monitor) and pass the hub's message on from a private address of the host.

## Building a release

```bash
# On Windows, set ANDROID_SDK_ROOT to an Android SDK with build-tools and a platform
python3 scripts/build/build_android.py              # 1. the APK (first: makes the signing key)
python3 scripts/build/build_windows.py              # 2. the Windows installer (includes the APK)
python3 scripts/build/build_desktop.py mac          #    the Mac app, for both kinds of Mac
python3 scripts/build/build_release.py              # 3. the zips (include the APK)
```

or `npm run build:all`.

| Output | Contents |
|---|---|
| `dist/TaskBridge-<version>.apk` | The Android app. minSdk 23 (Android 6), targetSdk 34. Also copied into the installer and the zips, so the PC can offer it to phones at `/TaskBridge.apk`. |
| `dist/TaskBridge-Setup-<version>.exe` | Windows installer: `TaskBridge.exe`, `app\` (the Windows app), `hub\`, `web\`, `docs\`, `python\`, `android\TaskBridge.apk`, and the `installed` marker (data goes to `%APPDATA%\TaskBridge`). |
| `dist/Task-String-<version>-Mac-….zip` | `Task String.app` for Apple silicon or Intel. Signed only ad hoc, so macOS asks; to avoid that, sign and notarize it with an Apple developer account. |
| `dist/TaskBridge-<version>.zip` | App, scripts, docs. Needs Python 3.8+ installed. |
| `dist/TaskBridge-<version>-Windows.zip` | The same plus `python/`: the official Windows Python from the NuGet `python` package (published by the Python Software Foundation), trimmed of pip, headers and import libraries. |

### The Android signing key

The first `build_android.py` run creates `android/signing/release.jks` (RSA 3072, valid 30 years) and `release.properties` with its random password. Both are ignored by git. **Back them up and keep them private.** Android installs an update over an existing app only if it's signed with the same key; with a different key, users must uninstall and pair again. To build releases on another machine, copy that folder there. GitHub never gets it.

The Python package's SHA-256 is pinned in `build_release.py`; a different download is refused. To move to a newer Python, download the new `.nupkg`, verify it, and add its version and hash to `PINNED_PYTHON`.

The bundled `python/` folder and `dist/` are not committed to git (see `.gitignore`).

### Stable and beta

| Branch | A release makes | Who gets it |
|---|---|---|
| `main` | a stable version: `VERSION`, or the next free number when that one is out already; a release of its own (`v1.9.0`) | everybody |
| `dev` | a beta: `1.9.1-beta.<commits since the last stable one>`; always the same release, `beta` | who chose Beta in Settings → Updates |

Work on `dev`; when a beta is good, merge `dev` into `main`. GitHub runs all tests on every push (`.github/workflows/ci.yml`). When they have passed, release from the Windows PC that has `android/signing/`:

```
python scripts/build/release.py release
```

It works out the version, builds the APK, the installer and the Mac apps, and puts them on the releases page with `update.json`, the list the apps read (`hub/updates.py`, `desktop/Hub/Updates.cs`, `Updates.java`). It refuses what is not committed, not pushed or not tested. It needs the tools named at the top of `build_android.py` and `build_windows.py`, the .NET 10 SDK, and the GitHub CLI, signed in. The releases must be public, because the apps read them without signing in.

`release.json` tells a build where its updates are. It is made from the `origin` remote, so a copy without one never looks. To try an update, build two versions with `TASKSTRING_RELEASES=http://127.0.0.1:<port>/releases` and serve `latest/download/update.json` from there.

The Mac app cannot use an installer: it unpacks the new app beside itself, ends, and a small script changes the two over (`desktop/Mac/System.cs`). `tests/mac_update.py` does that for real on GitHub's Mac on every push.

### Pictures

`python3 scripts/build/build_brand.py` draws the logo into every app; `node scripts/build/build_pictures.js` takes the screenshots and the banner of the README with invented tasks. GitHub shows `docs/images/banner.png` in link previews only after it is set by hand: repository → Settings → Social preview.

### Before a new number

1. `python3 scripts/build/release.py set 1.10.0` writes the version everywhere (not needed for the last digit: it goes up by itself).
2. Add a section to `CHANGELOG.md`; its first sentence is shown in the apps.

## Coding guidelines

- **Hub:** Python standard library only, compatible with Python 3.8. Keep it one file so it can be copied anywhere.
- **App:** plain ES2017+ JavaScript, no dependencies, no build step. All text shown in the UI goes through `esc()`. Anything that needs the network must also work through the Android bridge (`fetchT` → `nativeFetch`): the page inside the app can't use `fetch`.
- **Android:** Java 8 language level, no lambdas (the `dx` dexer), no libraries. The app declares `USE_EXACT_ALARM` for the on-the-minute brief; Google Play allows that permission only for alarm and calendar apps, so publishing on Play would mean switching to `SCHEDULE_EXACT_ALARM` and asking the user. Installing the APK directly is not affected.
- **Old WebViews:** the app's minimum is Android 6, whose WebView may be years old. Use only JavaScript syntax up to ES2019. Avoid newer CSS functions such as `color-mix()` (Chrome 111): a declaration that uses `var()` is accepted when the stylesheet loads and only fails later, so an earlier "fallback" declaration does **not** help; define plain colours as theme variables instead (`--bar`, `--check-ring`, …). For declarations without `var()` (e.g. `min()`, `clamp()`), a plain declaration first works as a fallback. Flex `gap` is fine (only spacing is lost). Build against API 23; reach newer APIs through reflection or guard them with `Build.VERSION.SDK_INT`. Keep `Brief.java` free of Android classes so it stays testable on the JVM.
- **Sync changes:** anything that changes the task format or sync rules needs a test in `tests/test_hub.py` and an update to [sync-protocol.md](sync-protocol.md).
- **Parser changes:** add cases to `tests/parser.test.js`, including phrases that must *not* be read as dates or times.
- **Docs:** user-visible changes go in `CHANGELOG.md` and the relevant page in `docs/`.
- Formatting follows `.editorconfig` (4 spaces for Python, PowerShell, Java and C; 2 for JS, HTML, CSS, XML and NSIS; CRLF for `.bat` files).

See [CONTRIBUTING.md](../CONTRIBUTING.md) for the pull-request process.
