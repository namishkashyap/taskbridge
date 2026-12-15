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

| | |
|---|---|
| **Works on its own** | The PC and the phone each keep a full copy of your tasks and work with no connection. |
| **Local sync** | Syncs within a second or two when both are on the same Wi-Fi, a phone hotspot, USB tethering or a LAN. Nothing goes through the internet. |
| **Opens by itself** | Starts when you sign in to your PC and shows today's list when you unlock it or open the lid (once a day, every time, or never). |
| **Today view** | What's due today, what's **in progress since this morning**, what's overdue, what's pending, and the next 7 days. |
| **Voice input** | Tap the mic and say "Call the bank tomorrow at 11 a.m., urgent". Date, time and priority are filled in for you. |
| **Morning brief** | Optional 10 AM summary and reminders for timed tasks, pushed to your phone (via the free ntfy app). "Read my day" reads it out loud. |
| **Private by design** | A pairing code protects your tasks; HTTPS for the phone uses a certificate authority that only works for home-network addresses. |
| **Nothing to install** | The hub is a single Python file using only the standard library. The Windows download even brings its own Python. |

## Quick start

**Windows:** download `TaskBridge-<version>-Windows.zip`, unzip it to a permanent folder, and double-click **`Install on Windows.bat`**.

**macOS / Linux:** install Python 3.8+, then run:

```bash
bash scripts/macos/install.sh     # macOS
bash scripts/linux/install.sh     # Linux
```

**Phone:** on the PC open TaskBridge → **Settings** → **Connect your phone**, scan the QR code and follow the three steps.

Full instructions: **[docs/getting-started.md](docs/getting-started.md)**.

Just trying it? `python3 hub/server.py --open` (or double-click `Start TaskBridge.bat` on Windows).

## How it works

```
   PC (browser window)                       Phone (home-screen app)
   ┌───────────────────┐                     ┌───────────────────┐
   │ TaskBridge app    │                     │ TaskBridge app    │
   │ own copy of tasks │                     │ own copy of tasks │
   └─────────┬─────────┘                     └─────────┬─────────┘
   http://localhost:8765                 https://<pc-ip>:8766 (Wi-Fi / LAN)
             │                                         │
             └──────────────►  TaskBridge hub  ◄───────┘
                               hub/server.py on the PC
                               data/tasks.json (master copy + daily backups)
```

Each device saves changes locally first and syncs with the hub right after a change, every 30 seconds, and when the app is opened. If the same task was changed on two devices while apart, the later change wins on every device. Details: [docs/architecture.md](docs/architecture.md) and [docs/sync-protocol.md](docs/sync-protocol.md).

## Project layout

```
taskbridge/
├── hub/server.py            the hub: sync server, HTTPS, auto-open, morning brief (Python 3.8+, stdlib only)
├── web/                     the app (same code on PC and phone): HTML, CSS, JS, service worker, icons
├── scripts/
│   ├── windows/             install.ps1 / uninstall.ps1 (auto-start, unlock/wake task, shortcut)
│   ├── macos/install.sh     LaunchAgent
│   ├── linux/install.sh     XDG autostart + app-menu entry
│   └── build/               build_release.py: makes the download zips
├── tests/                   parser tests (Node), hub tests (Python), end-to-end test (Playwright)
├── docs/                    documentation
├── Install on Windows.bat   double-click setup
├── Start TaskBridge.bat     run without installing
├── Uninstall TaskBridge.bat remove auto-start (keeps your tasks)
└── data/                    created on first run: tasks, backups, settings, certificates (private, not in git)
```

## Documentation

| Document | What's in it |
|---|---|
| [Getting started](docs/getting-started.md) | Installing on Windows, macOS and Linux; connecting your phone |
| [User guide](docs/user-guide.md) | Every feature: Today view, voice, what you can say, morning brief, reminders, settings |
| [Configuration](docs/configuration.md) | Settings, `config.json`, command-line options, the data folder |
| [Architecture](docs/architecture.md) | Components, data flow, offline behaviour, design decisions |
| [Sync protocol & API](docs/sync-protocol.md) | The sync algorithm and every HTTP endpoint |
| [Security](docs/security.md) | Pairing, the local certificate authority, threat model |
| [Troubleshooting](docs/troubleshooting.md) | Common problems and fixes |
| [Development](docs/development.md) | Running from source, tests, building releases, contributing |
| [Possibilities](docs/possibilities.md) | Other ways this could be built (native, cloud, existing apps) and the roadmap |

## Running the tests

```bash
node tests/parser.test.js                    # voice/typing parser (40 phrases)
python3 -m unittest discover -s tests -v     # hub: sync rules, auth, rate limit, input cleaning, paths
npm install && npm run test:e2e              # PC + phone browsers syncing through a real hub
```

## Status

Version **1.0.0**. Tested automatically on Linux (unit tests, and Chromium end-to-end tests with a desktop and an emulated Android phone). The Windows and macOS installers and real phones still need testing on real devices; see [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE). Third-party components are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
