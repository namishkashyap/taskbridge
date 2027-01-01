<p align="center"><img src="docs/images/logo.svg" width="88" alt="TaskBridge logo"></p>

<h1 align="center">TaskBridge</h1>

<p align="center"><b>One task list on your PC and your phone, synced over your own Wi-Fi or LAN.<br>No cloud, no account, works offline.</b></p>

<p align="center">
  <a href="docs/getting-started.md">Getting started</a> ·
  <a href="docs/user-guide.md">User guide</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/troubleshooting.md">Troubleshooting</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

![TaskBridge on a PC, on a phone, and the phone setup page](docs/images/preview.png)

## Features

> On the PC this is now called **Task String** and works as one app with String Wall. The Android app and the technical names still say TaskBridge.

| | |
|---|---|
| **Works on its own** | The PC and the phone each keep a full copy of your tasks and work with no connection. |
| **Local sync** | Syncs within a second or two when both are on the same Wi-Fi, a phone hotspot, USB tethering or a LAN. Nothing goes through the internet. |
| **Opens by itself** | Starts when you sign in to your PC and shows today's list when you unlock it or open the lid (once a day, every time, or never). |
| **Today view** | What's due today, what's **in progress since this morning**, what's overdue, what's pending, and the next 7 days. |
| **Designs and themes** | Five designs and 72 themes, the same ones as on the wallpaper of String Wall. The phone can wear what the wall wears. |
| **Your devices talk** | Changes arrive at once. Send a text or link from the phone to the PC, or back. |
| **Voice input** | Tap the mic and say "Call the bank tomorrow at 11 a.m., urgent". Date, time and priority are filled in for you. |
| **Android app** | **Finds your PC by itself**: press Connect on both and you're done. A **home-screen widget** with today's tasks, the **morning brief as a notification** at 10 AM (time set on the PC), **voice notes that work without internet**, **reminders** with *Done* and *In 10 minutes*, **share into the app** from WhatsApp, Gmail or Chrome, and read-aloud. |
| **Repeating tasks** | "Gym every Monday", "pay rent on the 5th of every month". Finish one and the next appears, on every device. |
| **Morning brief** | Optional 10 AM summary: a notification from the Android app, or pushed via the free ntfy app (iPhone too), plus reminders for timed tasks. "Read my day" reads it out loud. |
| **Private by design** | A pairing code protects your tasks; HTTPS for the phone uses a certificate authority that only works for home-network addresses, and the Android app pins it. |
| **Easy to install** | A normal Windows installer (no admin rights, brings its own Python) and an Android APK. The hub itself is a single Python file using only the standard library. |

## Quick start

**Windows:** download and run **`TaskBridge-Setup-<version>.exe`**. (Unsigned: if Windows says "Windows protected your PC", click **More info → Run anyway**.)

**Android:** install `TaskBridge-<version>.apk` and open it on the same Wi-Fi as the PC. The phone and the PC find each other: press **Connect** on both. That's all. (To download the app from your PC: TaskBridge → **Settings** → **Connect your phone** → scan the QR code.)

**iPhone:** on the PC, open **Settings** → **Connect your phone**, scan the QR code and follow the three steps on the page (it ends up as a Home Screen app).

**Mac (macOS 14 or newer):** unzip `Task-String-<version>-Mac-Apple-silicon.zip` (M1 and later) or `...-Mac-Intel.zip` and follow `Read me first.txt`: move the app to Applications and run one line in Terminal, because the app is not registered with Apple. This app has not been run on a real Mac yet.

**Linux:** install Python 3.8+, unzip `TaskBridge-<version>.zip`, then run `bash scripts/linux/install.sh`.

Full instructions: **[docs/getting-started.md](docs/getting-started.md)**.

Just trying it from source? `python3 hub/server.py --open`.

## How it works

```
   PC (Windows or Mac app)                   Phone (Android app / iPhone home-screen app)
   ┌───────────────────┐                     ┌───────────────────┐
   │ TaskBridge app    │                     │ TaskBridge app    │
   │ own copy of tasks │                     │ own copy of tasks │
   └─────────┬─────────┘                     └─────────┬─────────┘
   http://localhost:8765                 https://<pc-ip>:8766 (Wi-Fi / LAN)
             │                                         │
             └──────────────►  TaskBridge hub  ◄───────┘
                               hub/server.py on the PC
                               tasks.json (master copy + daily backups)
```

Each device saves changes locally first and syncs with the hub right after a change, every 30 seconds, and when the app is opened. If the same task was changed on two devices while apart, the later change wins on every device. Details: [docs/architecture.md](docs/architecture.md) and [docs/sync-protocol.md](docs/sync-protocol.md).

## Project layout

```
taskbridge/
├── hub/server.py            the hub: sync server, HTTPS, auto-open, morning brief (Python 3.8+, stdlib only)
├── web/                     the app (same code on PC, phone browser and inside the Android app)
├── desktop/                 the Windows app (WinUI 3), the Mac app (Avalonia) and what they share (C#)
├── brand/                   logos and the brand guideline
├── android/                 Android app: WebView shell, native bridge, widget, morning-brief alarm (Java, no Gradle)
├── packaging/windows/       Windows installer (NSIS) and the TaskBridge.exe launcher (C)
├── scripts/
│   ├── windows/             install.ps1 / uninstall.ps1 for the zip download
│   ├── macos/install.sh     LaunchAgent
│   ├── linux/install.sh     XDG autostart + app-menu entry
│   └── build/               build_android.py (APK), build_windows.py (installer),
│                            build_desktop.py (Mac app), build_release.py (zips)
├── tests/                   parser (Node), hub (Python), Android logic (Java), end-to-end (Playwright)
├── docs/                    documentation
├── Install on Windows.bat   setup for the zip download
├── Start TaskBridge.bat     run without installing
├── Uninstall TaskBridge.bat remove auto-start (keeps your tasks)
└── data/                    created on first run when run from a folder: tasks, backups, settings, certificates
                             (the Windows installer uses %APPDATA%\TaskBridge instead; private, not in git)
```

## Documentation

| Document | What's in it |
|---|---|
| [Getting started](docs/getting-started.md) | Installing on Windows, macOS and Linux; installing the Android app; connecting your phone |
| [User guide](docs/user-guide.md) | Every feature: Today view, voice, what you can say, the Android app and widget, morning brief, reminders, settings |
| [Configuration](docs/configuration.md) | Settings, `config.json`, command-line options, the data folder |
| [Architecture](docs/architecture.md) | Components, data flow, offline behaviour, design decisions |
| [Sync protocol & API](docs/sync-protocol.md) | The sync algorithm and every HTTP endpoint |
| [Security](docs/security.md) | Pairing, the local certificate authority, threat model |
| [Troubleshooting](docs/troubleshooting.md) | Common problems and fixes |
| [Development](docs/development.md) | Running from source, tests, building the APK, the Windows installer and the zips |
| [Possibilities](docs/possibilities.md) | Other ways this could be built (native, cloud, existing apps) and the roadmap |

## Running the tests

```bash
node tests/parser.test.js                    # voice/typing parser (40 phrases)
dotnet run --project desktop/Tests           # the same phrases and the sync, in the desktop apps
python3 tests/hubs.py                        # the Mac app's hub answers as hub/server.py does
node tests/voice.test.js                     # spoken notes to tasks
python3 -m unittest discover -s tests -v     # updates; hub: sync rules, auth, rate limit, input cleaning, paths, shutdown
python3 scripts/build/build_android.py --test  # Android app logic on the JVM (brief, merge, alarm time, address check)
npm install && npm run test:e2e              # PC + phone browsers, and the Android app's page, against a real hub
```

## Status

Version **1.9.0**. New in 1.9.0: updates, tried for real on Android 15 (emulator) with a stand-in for GitHub; on Windows up to the start of the installer. New in 1.8.0: numbers and parts for devices, tested automatically in the page, both hubs and what the desktop apps share. New in 1.7.0: the Windows app was driven by hand-written UI checks on Windows 11; the Mac app was driven the same way on Windows, built for both kinds of Mac, and not yet run on a Mac. Before that: Tested automatically: unit tests on Linux, Windows and macOS in CI; end-to-end tests in Chromium (PC, phone browser, and the Android app's page with its bridge); the Windows installer and the hub on the bundled Windows Python under Wine (install, update while running, start, stop, uninstall). The Android app was tested by hand on Android 9 (Android-x86 in an emulator) against a real hub: download from the setup page, install, pairing link, sync both ways, voice input, widget, morning notification, restart, and app update. Version 1.4.0 was tested by hand on a Pixel 7a (Android 17) with a Windows 11 PC: install, update, Connect on both, a spoken task to the PC, a change and a deletion back. The end-to-end tests were not run again for 1.4.0 and 1.5.0; the page of 1.5.0 was checked in Chrome, and its reminders and sharing by hand on Android 15 (emulator). See [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE). Third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
