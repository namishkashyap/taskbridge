# Architecture

TaskBridge is an **offline-first web app** plus a small **hub** that runs on the PC. There is no cloud service.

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
| Hub | `hub/server.py` | Serves the app, stores the master copy, syncs devices, makes HTTPS certificates, opens the dashboard, sends the brief and reminders. One file, Python 3.8+ standard library only. |
| App | `web/index.html`, `app.js`, `style.css` | The UI. Same code on PC and phone. Keeps its own copy of the tasks in `localStorage`. |
| Parser | `web/parser.js` | Turns "Call bank tomorrow at 11am urgent" into title, date, time, priority, status. Pure function, also loadable in Node for tests. |
| Service worker | `web/sw.js` | Caches the app so it opens with no connection (cache first, refreshed in the background). Never caches `/api/`. |
| Phone setup | `web/phone.html`, `phone.js` | Certificate download and check, pairing link, add-to-home-screen help. |
| QR code | `web/vendor/qrcode.js` | Third-party QR generator (MIT). |
| Installers | `scripts/windows`, `scripts/macos`, `scripts/linux` | Auto-start at sign-in; on Windows also the unlock/wake task and shortcuts. |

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
  "status": "todo",
  "startedAt": null,
  "doneAt": null,
  "createdAt": 1797357281196,
  "updatedAt": 1797357281196,
  "deleted": false,
  "device": "b3f0…"
}
```

| Field | Notes |
|---|---|
| `id` | 128-bit random hex, made on the device that created the task |
| `due`, `time` | Local date `YYYY-MM-DD` and time `HH:MM`, or `null` |
| `priority` | `normal` or `high` |
| `status` | `todo`, `doing` (in progress) or `done` |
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

## Opening on the PC

| Trigger | Mechanism | Runs |
|---|---|---|
| Sign-in | Startup-folder shortcut / LaunchAgent / XDG autostart | `hub/server.py --detach` |
| Unlock, wake from sleep (Windows) | Task Scheduler: session-unlock trigger and Power-Troubleshooter event 1 | `hub/server.py --detach` |
| Desktop shortcut | Shortcut | `hub/server.py --detach --open` |

`--detach` starts the hub in the background if it isn't already running (on Windows with `pythonw.exe`, breaking away from the Task Scheduler job so it keeps running), then opens the dashboard according to `openOnSignIn`. "Opened today" is recorded in `data/state.json`. The dashboard opens as a Chrome/Edge `--app` window when one of those browsers is found.

## HTTPS for phones

Phones only allow service workers (offline start) and the microphone API on secure origins. The PC's own browser uses `http://localhost`, which counts as secure, but the phone has to use the PC's LAN address. So the hub:

1. Creates a private **certificate authority** once (RSA-2048, 10 years), implemented in pure Python (no OpenSSL needed). The CA is **name-constrained** to private IPv4 ranges, `localhost` and `.local`, so even if its key leaked it could not vouch for public websites.
2. Issues a **server certificate** for the PC's current private IP addresses (and `<pc-name>.local`), valid 397 days, renewed automatically when the addresses change.
3. Serves HTTPS on port 8766 with that certificate. The TLS handshake runs per connection in its own thread, so a stalled client can't block the hub.

Phones install the CA once (setup page step 1). Details: [security.md](security.md).

## Design decisions

| Decision | Why |
|---|---|
| Web app (PWA) instead of native apps | One codebase for Windows, Mac, Linux, Android and iPhone; nothing to install from an app store; no developer accounts. Trade-off: no home-screen widget. |
| Hub on the PC instead of peer-to-peer | Browsers can't listen for connections, so one side must be a server. The PC is on when you work and has storage. |
| No cloud | Privacy, no account, works on a hotspot with no internet. Trade-off: the phone syncs only on the same network (or through Tailscale). |
| Standard-library Python | Nothing to `pip install`; runs on any Python 3.8+; the Windows download bundles Python so users install nothing. |
| Last-writer-wins per task | Simple and predictable for a personal task list; conflicts are rare (same task, two devices, both offline). |
| Server sequence numbers for pulls | Incremental sync that doesn't depend on device clocks. |
| `localStorage` instead of IndexedDB | Small data, synchronous API, simpler code; a few thousand tasks fit easily. |
