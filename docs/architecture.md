# Architecture

Task String is an **offline-first web app** plus a small **hub** that runs on the PC. On Android the same web app runs inside a thin native app that adds a widget, notifications and pinned HTTPS. There is no cloud service.

## Components

```
┌──────────────────────────── PC ────────────────────────────┐        ┌────────── Phone ──────────┐
│                                                            │        │                           │
│  Browser app window          hub/server.py                 │  Wi-Fi │  Home-screen app (PWA)    │
│  ┌──────────────┐  HTTP      ┌──────────────────────────┐  │  / LAN │  ┌──────────────┐         │
│  │ web/ app     │◄──────────►│ HTTP  :8765  (localhost) │  │        │  │ web/ app     │         │
│  │ localStorage │  localhost │ HTTPS :8766  ◄───────────┼──┼────────┼──┤ localStorage │         │
│  └──────────────┘            │                          │  │        │  │ service      │         │
│                              │ Store → data/tasks.json  │  │        │  │ worker cache │         │
│  Startup shortcut ──────────►│ Certs → data/certs/      │  │        │  └──────────────┘         │
│  Unlock / wake task ────────►│ background loop:         │  │        │                           │
│  (--detach)                  │   brief, reminders,      │──┼── ntfy (optional, internet) ──► 🔔  │
│                              │   IP/cert check          │  │        │                           │
│                              └──────────────────────────┘  │        └───────────────────────────┘
└────────────────────────────────────────────────────────────┘
```

| Component | Path | Role |
|---|---|---|
| Hub | `hub/server.py` | Serves the app, stores the master copy, syncs devices, makes HTTPS certificates, opens the dashboard, sends the brief and reminders. Python 3.8+ standard library only. |
| Finding phones | `hub/nearby.py` | Answers phones looking for the PC (UDP), and the "press Connect on both" pairing. |
| Windows extras | `hub/winui.py` | The icon near the clock with its notifications, and the firewall check and rule. |
| App | `web/index.html`, `app.js`, `style.css` | The UI. Same code on PC and phone. Keeps its own copy of the tasks in `localStorage`. |
| Parser | `web/parser.js` | Turns "Call bank tomorrow at 11am urgent" into title, date, time, priority, status. Pure function, also loadable in Node for tests. |
| Service worker | `web/sw.js` | Caches the app so it opens with no connection (cache first, refreshed in the background). Never caches `/api/`. |
| Phone setup | `web/phone.html`, `phone.js` | Certificate download and check, pairing link, add-to-home-screen help. |
| QR code | `web/vendor/qrcode.js` | Third-party QR generator (MIT). |
| Android app | `android/` | Java shell around the same `web/` app (see below): WebView, native bridge, pinned HTTPS, voice and text-to-speech, morning-brief alarm and notification, home-screen widget. |
| Windows installer | `packaging/windows/` | NSIS installer (per user, no admin) and `TaskBridge.exe`, a small C launcher that runs the bundled `python\pythonw.exe hub\server.py` without a console window. |
| Scripts for the zip download | `scripts/windows`, `scripts/macos`, `scripts/linux` | Auto-start at sign-in; on Windows also the unlock/wake task and shortcuts. |

## Data model

One task:

```json
{
  "id": "c06da13821d6379b1f1ce7da1a06e754",
  "title": "Call bank",
  "notes": "",
  "due": "2026-12-16",
  "time": "11:00",
  "priority": "normal",
  "repeat": null,
  "mins": null,
  "status": "todo",
  "startedAt": null,
  "doneAt": null,
  "createdAt": 1797357281196,
  "updatedAt": 1797357281196,
  "deleted": false,
  "device": "b3f0…",            // who changed it last
  "by": "b3f0…"                 // who added it; the hub fills it in
}
```

| Field | Notes |
|---|---|
| `id` | 128-bit random hex, made on the device that created the task |
| `due`, `time` | Local date `YYYY-MM-DD` and time `HH:MM`, or `null` |
| `priority` | `normal` or `high` |
| `status` | `todo`, `doing` (in progress) or `done` |
| `repeat` | `null`, or the rule: `2d` every 2 days, `1w` weekly, `w135` on Mon, Wed and Fri (0 is Sunday), `1m31` monthly on the 31st or the last day, `1y29` yearly. The device that finishes the task adds the next one, with the id `<first id>~<YYYYMMDD>`, so two devices make the same task. `tests/repeat.json` holds the shared test cases. |
| `mins` | How long it takes, 1 to 1440 minutes, or `null`. A change that leaves the field out (an app from before 1.10) keeps what the hub has. Free time is never stored: each device works it out from the tasks and its own hours of the day, in `web/free.js` and `desktop/Core/Free.cs`, held to the same cases in `tests/free.json`. |
| `startedAt`, `doneAt` | Epoch milliseconds, set when started / finished |
| `updatedAt` | Epoch milliseconds of the last change, in hub-adjusted time. Drives conflict resolution. |
| `deleted` | Tombstone: deleted tasks are kept with `deleted: true` so the deletion syncs everywhere |
| `device` | Device id of the last change; tie-breaker |

The hub stores `data/tasks.json` as `{ "epoch", "seq", "tasks": { id: task + "_seq" } }`.

## Data flow

1. **Every change is local first.** The app writes the task to `localStorage`, marks its id as *dirty* and re-renders immediately. No network is needed.
2. **Sync** (debounced right after a change, every 30 s while visible, on focus, on reconnect, or tapping the pill): the app sends its dirty tasks and the last sequence number it has seen; the hub merges and returns everything newer. See [sync-protocol.md](sync-protocol.md).
3. **Other devices** pick up the change on their next sync.

## Offline behaviour

| Situation | What happens |
|---|---|
| Phone away from home | App opens from the service-worker cache; changes are queued; pill shows *Offline · N saved here*; sent on the next successful sync |
| Hub not running | Same as above, on every device |
| PC browser, hub stopped | The PC page needs the hub to load (served from `localhost`); once loaded it keeps working |
| Hub data replaced (`--restore` from a backup, data folder lost, new PC) | The hub's `epoch` changes; devices notice and re-send everything they have, so nothing is lost |

## The Android app

```
┌─────────────────────────── TaskBridge app (app.taskbridge.android) ───────────────────────────┐
│  MainActivity: full-screen WebView                                                            │
│    https://appassets.androidplatform.net/index.html  ← served from the APK's assets/web/      │
│    (the same web/ files; CSP connect-src 'none': the page never touches the network itself)  │
│         │ window.TaskBridgeAndroid (Bridge.java)            ▲ window.__tbNative.done/event    │
│         ▼                                                   │                                 │
│  Net.java  HTTPS to the hub, trusting only the pinned CA ───┼──► hub :8766 (home network only)│
│  Voice: TinyASR in the page   Read aloud: TextToSpeech      │                                 │
│  Store.java  tasks snapshot + settings ──► TodayWidget (home screen)                          │
│  Alarms / BriefReceiver  morning brief at the PC's brief time ──► notification                │
└───────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Same app, native plumbing.** `web/app.js` checks for `window.TaskBridgeAndroid`. If present, it sends HTTP through the bridge instead of `fetch`, uses the phone's speech recognizer and text-to-speech, skips the service worker, and tells the app about every change (`saveSnapshot`) and the brief settings from the PC (`setBrief`). Answers come back asynchronously through `window.__tbNative.done(id, result)`; events (`paired`, `resume`, `add`) through `window.__tbNative.event`.
- **Finding the PC.** While the app is open and not connected, `Nearby.java` asks the Wi-Fi for PCs (`Finder.java`) and holds a `PairSession` with each one found, until Connect was pressed on both. Once connected it stores the PC's CA, address and id; when the address stops answering, it looks for the same id again. `SyncJob` (JobScheduler, about every 15 minutes, Wi-Fi only) does the same in the background. Protocol: [sync-protocol.md](sync-protocol.md#finding-the-pc-udp-8767).
- **Pairing by hand.** The PC's setup page links to `taskbridge://pair?host=…&port=…&http=…&key=…&fp=…`. The app downloads `http://host:8765/ca.crt`, checks its SHA-256 against `fp`, then calls `/api/ping` over HTTPS with the key. Only then does it store the CA (pinned) and the address.
- **Morning brief.** An `AlarmManager` alarm (`setAndAllowWhileIdle`) at the brief time. When it fires, the app pulls the latest tasks from the hub if it can (5 s timeout), merges them with its snapshot (same last-writer-wins rule), and posts the notification. Re-scheduled after reboot, app update and clock or time-zone changes. Same catch-up rule as the hub: up to 3 hours late.
- **Widget.** Built from the snapshot with the same rules as the hub's brief text (`Brief.java`): in progress, overdue, due today by time.
- **Build.** No Gradle: `aapt` → `javac` (Java 8 bytecode against the API 23 `android.jar`) → `dx` → `zipalign` → `apksigner`. Newer APIs (notification channels) are used through reflection, so the app targets Android 14 while building against API 23.

## Opening on the PC

| Trigger | Mechanism | Runs |
|---|---|---|
| Sign-in | Startup-folder shortcut / LaunchAgent / XDG autostart | `hub/server.py --detach` (Windows installer: `TaskBridge.exe --background`) |
| Unlock, wake from sleep (Windows) | Task Scheduler: session-unlock trigger and Power-Troubleshooter event 1 | `hub/server.py --detach` (Windows installer: `TaskBridge.exe --background`) |
| Desktop / Start menu shortcut | Shortcut | `hub/server.py --detach --open` (Windows installer: `TaskBridge.exe`) |

`--detach` starts the hub in the background if it isn't already running (on Windows with `pythonw.exe`, breaking away from the Task Scheduler job so it keeps running), then opens the dashboard according to `openOnSignIn`. "Opened today" is recorded in `state.json` in the data folder. On Windows the dashboard is the Windows app, `app\Task String.exe`; without it, or with `openAs` set to `page`, it is the page in a Chrome/Edge `--app` window.

## The desktop apps

`desktop/` holds two windows over the same rules:

| Folder | What it is |
|---|---|
| `Core/` | C#: reading a typed task, the lists, repeats and the sync, as in `web/`. Both apps use it. `tests/parser.json` holds the phrases that both languages must read alike. |
| `Windows/` | The Windows app: WinUI 3 (Fluent). It talks to `hub/server.py` on `localhost` like the page does and starts it when it is not running. |
| `Mac/` | The Mac app: Avalonia, with a menu bar item, notifications and start at login. |
| `Hub/` | The hub in C#, inside the Mac app, because a Mac has no Python. It keeps the same files and answers the same requests; `tests/hubs.py` asks both the same things and compares. A change to `hub/server.py` needs the same change here. |

Each app keeps its own copy of the tasks (`desktop.json` in the data folder), so it works while the hub is off.

## HTTPS for phones

Phones only allow service workers (offline start) and the microphone API on secure origins. The PC's own browser uses `http://localhost`, which counts as secure, but the phone has to use the PC's LAN address. So the hub:

1. Creates a private **certificate authority** once (RSA-2048, 10 years), implemented in pure Python (no OpenSSL needed). The CA is **name-constrained** to private IPv4 ranges, `localhost` and `.local`, so even if its key leaked it could not vouch for public websites.
2. Issues a **server certificate** for the PC's current private IP addresses (and `<pc-name>.local`), valid 397 days, renewed automatically when the addresses change.
3. Serves HTTPS on port 8766 with that certificate. The TLS handshake runs per connection in its own thread, so a stalled client can't block the hub.

Phones install the CA once (setup page step 1). The Android app instead pins the CA itself (see above), so nothing is installed on the phone. Details: [security.md](security.md).

## Design decisions

| Decision | Why |
|---|---|
| Web app (PWA), plus a thin Android shell | One codebase for Windows, Mac, Linux, Android and iPhone; nothing from an app store; no developer accounts. The Android shell reuses that code and adds only what a web page can't do: a home-screen widget, a scheduled notification without internet, and pinned HTTPS without installing a certificate. |
| A Windows app and a Mac app beside the page | The page was first because one piece of code serves every device, and the phones still use it. A window of the system starts faster, needs no browser, and has the controls, keyboard and screen-reader support people know. WinUI 3 runs only on Windows, so the Mac has its own window over the same `Core/`. |
| Android app without Gradle or the Android SDK manager | Builds from Ubuntu packages in seconds, with no downloads from Google during the build; small APK (under 1 MB). |
| Windows installer with NSIS and a tiny C launcher | Per-user install without admin rights, a real Start-menu app with an icon and an uninstaller, while the hub stays a plain Python file. |
| Hub on the PC instead of peer-to-peer | Browsers can't listen for connections, so one side must be a server. The PC is on when you work and has storage. |
| No cloud | Privacy, no account, works on a hotspot with no internet. Trade-off: the phone syncs only on the same network (or through Tailscale). |
| Standard-library Python | Nothing to `pip install`; runs on any Python 3.8+; the Windows download bundles Python so users install nothing. |
| Last-writer-wins per task | Simple and predictable for a personal task list; conflicts are rare (same task, two devices, both offline). |
| Server sequence numbers for pulls | Incremental sync that doesn't depend on device clocks. |
| `localStorage` instead of IndexedDB | Small data, synchronous API, simpler code; a few thousand tasks fit easily. |
