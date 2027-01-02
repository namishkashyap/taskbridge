<p align="center"><img src="docs/images/banner.png" alt="Task String on Windows and on a phone: one task list on your computer and your phone, with no cloud and no account"></p>

<h1 align="center">Task String</h1>

<p align="center">A planner for your computer and your phone. The two sync directly over your own Wi-Fi.</p>

<p align="center">
  <a href="../../actions/workflows/ci.yml"><img src="../../actions/workflows/ci.yml/badge.svg?branch=dev" alt="Tests"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-8E2F2A" alt="MIT license"></a>
</p>

<p align="center">
  <a href="#download"><b>Download</b></a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="docs/getting-started.md">Getting started</a> ·
  <a href="docs/user-guide.md">User guide</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

## Why

You write a task on the phone and need it on the computer. Most apps solve that by keeping your list on a company's server. Task String keeps it on your own devices.

| The problem | What Task String does |
|---|---|
| The list is on the other device | Both have a full copy. A change arrives within a second or two |
| No internet, or the service is down | Everything works offline. The devices catch up when they meet again |
| You need an account, and someone else holds your plans | There is no account and no server. Tasks go from device to device on your own network |
| Typing on a phone is slow | Say it: *"Call the bank tomorrow at 11, urgent"*. The Android app understands it without internet |
| You forget to open the planner | It opens when you first unlock the PC, and the phone shows the day at 10 in the morning |

## Download

| | File | Needs |
|---|---|---|
| **Android** | [`Task-String-Android.apk`](../../releases/latest) | Android 6 or newer |
| **Windows** | [`Task-String-Windows-Setup.exe`](../../releases/latest) | Windows 10 or 11, 64-bit. No administrator rights |
| **Mac, Apple silicon** | [`Task-String-Mac-Apple-silicon.zip`](../../releases/latest) | macOS 14 or newer, M1 or later |
| **Mac, Intel** | [`Task-String-Mac-Intel.zip`](../../releases/latest) | macOS 14 or newer |

All files are on the [releases page](../../releases). Test versions are there too, marked *beta*; until the first stable version is out, take the newest of those.
On an iPhone, or on Linux, use the page that the computer serves: [Getting started](docs/getting-started.md).

**Connect the two:** open Task String on both while they are on the same Wi-Fi and press **Connect** on each. The same four digits on both screens show that it is the right device.

<details>
<summary>Windows or macOS warns about the app. Why?</summary>

The files are not signed with a paid Microsoft or Apple certificate, so the systems do not know who made them.

- **Windows:** click **More info**, then **Run anyway**.
- **Mac:** move the app to Applications and run `xattr -cr "/Applications/Task String.app"` once in Terminal.
- **Android:** allow your browser to install apps when it asks.

`update.json` in each release lists the SHA-256 of every file, if you want to check a download.
</details>

## What it looks like

<table>
  <tr>
    <td width="25%"><img src="docs/images/app-today.png" alt="Today: the day on one string, with its free time"></td>
    <td width="25%"><img src="docs/images/app-calendar.png" alt="Calendar: a taller wave is a busier day"></td>
    <td width="25%"><img src="docs/images/app-night.png" alt="The same list in a dark theme"></td>
    <td width="25%"><img src="docs/images/app-settings.png" alt="Settings"></td>
  </tr>
  <tr><td align="center">Today</td><td align="center">Calendar</td><td align="center">Night</td><td align="center">Settings</td></tr>
</table>

<table>
  <tr>
    <td width="50%"><img src="docs/images/app-windows-calendar.png" alt="The calendar in the Windows app"></td>
    <td width="50%"><img src="docs/images/string-wall.jpg" alt="String Wall: the same tasks on the wallpaper"></td>
  </tr>
  <tr><td align="center">The Windows app</td><td align="center">String Wall, a companion that shows the tasks on the wallpaper (not in this repository)</td></tr>
</table>

## What it can do

- **Today, calendar, all, done.** What is in progress, overdue, due today and coming in the next 7 days.
- **Voice.** A small speech model ([TinyASR](https://github.com/dkaraush/tinyasr)) is inside the Android app: English, Spanish, Italian and Portuguese, without internet. Other languages use the phone's own voice typing.
- **Spoken questions.** *"What do I have today?"*, *"Mark call the bank as done"*.
- **Repeating tasks.** *"Gym every Monday"*, *"pay rent on the 5th of every month"*.
- **Android extras.** Home-screen widget, morning brief, reminders with *Done* and *In 10 minutes*, sharing into the app.
- **Your devices talk.** Send a text or a link from the phone to the computer, or back.
- **Free time.** Your day is one string that shows how much of it is free, and finds a time for a task that has none.
- **Six designs and more than 70 themes,** and your own colours.
- **Updates by themselves,** stable or beta.

## How it works

Every device keeps its own copy. The computer also runs a small program, the *hub*, that passes changes on.

```mermaid
flowchart TB
  A["Task String on the phone<br>with its own copy"]:::app
  H["Hub on the computer<br>main copy and daily backups"]:::store
  B["Task String on the computer<br>with its own copy"]:::app
  A <-->|"HTTPS over your own Wi-Fi"| H
  H <-->|"inside the computer"| B
  classDef app fill:#8E2F2A,stroke:#8E2F2A,color:#FFFDF8
  classDef store fill:#F0B567,stroke:#F0B567,color:#24211D
```

When you write a task, it is saved on the device first and sent after that. That is why it works with no connection.

```mermaid
flowchart TB
  S["You say: Call the bank tomorrow at 11"] --> P["The phone writes it down,<br>without internet, and keeps it"]:::app
  P --> Q{"Same network<br>as the computer?"}
  Q -->|yes| N["Sent at once"]:::app
  Q -->|no| W["Waits on the phone"]:::store
  W -->|"both are back home"| N
  N --> D["The task is on the computer"]
  classDef app fill:#8E2F2A,stroke:#8E2F2A,color:#FFFDF8
  classDef store fill:#F0B567,stroke:#F0B567,color:#24211D
```

Changed on both in the meantime? The later change wins, on every device.

New versions come from this page. Finished work goes to `main`, everything new is tried in `dev` first.

```mermaid
flowchart TB
  D["dev: everything new"]:::store --> T1["Tests"] --> B1["Beta version"]:::store --> P1["Devices set to Beta"]
  D -->|"when it is good"| M["main: finished work"]:::app --> T2["Tests"] --> S1["Stable version"]:::app --> P2["Everybody else"]
  classDef app fill:#8E2F2A,stroke:#8E2F2A,color:#FFFDF8
  classDef store fill:#F0B567,stroke:#F0B567,color:#24211D
```

More: [Architecture](docs/architecture.md) · [Sync protocol](docs/sync-protocol.md)

## Privacy

- Tasks never leave your own devices. There is no account, no tracking and no advertising.
- A pairing code protects the list. The phone accepts only your computer's own certificate.
- Two things use the internet: looking for a new version here on GitHub, which you can turn off, and ntfy notifications, which are off until you set them up. In a browser, voice input uses the browser's own speech service.

What it protects against, and what not: [Security](docs/security.md).

## For developers

```bash
python3 hub/server.py --open       # run it from source, nothing to install
npm test                           # parser, voice, look and hub tests
python3 scripts/build/build_android.py --test
```

| Folder | What is in it |
|---|---|
| `hub/` | The hub: Python, standard library only |
| `web/` | The page for phones and browsers, also inside the Android app: plain JavaScript |
| `android/` | The Android app: Java, built without Gradle |
| `desktop/` | The Windows app (WinUI 3) and the Mac app (Avalonia): C# |
| `brand/` | Logo and brand guideline |
| `tests/` | Tests for all of them |

Some technical names still say *TaskBridge*, the name of the first versions. They stay, so that updates keep your tasks.

[Development](docs/development.md) · [Contributing](CONTRIBUTING.md) · [Configuration](docs/configuration.md) · [Troubleshooting](docs/troubleshooting.md)

## License

[MIT](LICENSE). Parts made by others: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
