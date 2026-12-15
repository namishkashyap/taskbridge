# Configuration

Most settings are changed in the app (**Settings**). This page lists everything, including what lives in files.

## Where settings live

| Setting | Stored | Shared by all devices? |
|---|---|---|
| Morning brief, reminders, ntfy address, open-on-sign-in | `data/config.json` on the PC | Yes |
| Ports, pairing code, app-window mode | `data/config.json` on the PC (edit the file) | Yes |
| Device name, voice language, PC address, pairing code entered | The browser's local storage on each device | No |

## `data/config.json`

Created on first run. Stop the hub before editing it by hand, then start it again.

| Key | Default | Values | Meaning |
|---|---|---|---|
| `httpPort` | `8765` | port | Plain HTTP: the PC's own browser (`http://localhost:8765`), basic mode and the phone setup page |
| `httpsPort` | `8766` | port | HTTPS for phones |
| `syncKey` | random | `XXXX-XXXX-XXXX` | The pairing code. Change it with `--new-key`, not by hand. |
| `openOnSignIn` | `"daily"` | `daily`, `always`, `never` | Open the dashboard on sign-in / unlock / wake |
| `appWindow` | `true` | bool | Open as a Chrome/Edge app window instead of a browser tab |
| `digestEnabled` | `true` | bool | Morning brief on/off |
| `digestTime` | `"10:00"` | `HH:MM` (24 h) | Brief time |
| `openDashboardAtDigest` | `false` | bool | Also open the dashboard on the PC at brief time |
| `ntfyUrl` | `""` | `https://…` | ntfy topic URL for the brief and reminders. Empty = no notifications. |
| `remindTimedTasks` | `true` | bool | Notification when a timed task is due (needs `ntfyUrl`) |

Only the fields shown in the app's settings can be changed over the network (`POST /api/config`); ports, the pairing code and `appWindow` can only be changed in the file on the PC.

## Command line

Run from the project folder:

```
python hub/server.py [option]
```

| Option | What it does |
|---|---|
| *(none)* | Start the hub in this window; open the dashboard per `openOnSignIn` |
| `--open` | Start (or reuse a running hub) and open the dashboard now |
| `--no-open` | Start without ever opening a window from this run |
| `--detach` | Make sure a hub is running in the background, open the dashboard per policy, then exit. Used by the auto-start shortcut and the unlock/wake task. |
| `--info` | Print the addresses, phone setup link and pairing code, then exit |
| `--new-key` | Make a new pairing code. Restart the hub; every device must pair again. |
| `--restore FILE` | Put a backup (for example `data/backups/tasks-2026-12-01.json`) back as the task list. Stop the hub first. The replaced file is kept as `backups/pre-restore-<time>.json`. Devices then send the hub everything they have, and the newest version of each task wins, so restoring recovers lost tasks without deleting newer work. |
| `--version` | Print the version |

Only one hub runs at a time. Starting another one detects the running hub and just opens the dashboard if asked.

## Environment variables

| Variable | Meaning |
|---|---|
| `TASKBRIDGE_DATA` | Use this folder for data instead of `data/` in the project folder |

If the project folder isn't writable, the hub falls back to `~/TaskBridge-data`.

## The data folder

```
data/
├── config.json        settings and the pairing code          (private)
├── tasks.json         the master copy of all tasks            (private)
├── state.json         "already opened today", "brief sent today", reminders sent
├── backups/           tasks-YYYY-MM-DD.json, one per day, last 14 kept (+ pre-restore-*.json)
├── certs/
│   ├── ca.key         certificate authority private key       (private, never leaves the PC)
│   ├── ca.crt         certificate authority (what phones install)
│   ├── server.key     HTTPS key
│   ├── server.crt     HTTPS certificate for this PC's addresses (renewed automatically)
│   └── ca.json, server.json   bookkeeping (names, addresses, expiry)
└── taskbridge.log     log file (rotates at 512 KB, 2 old files kept)
```

`data/` is excluded from git. Back it up like any personal file. Copying it to a new PC moves everything, including pairings.

## Ports and firewall

| Port | Protocol | Who connects |
|---|---|---|
| 8765 | HTTP | This PC's browser; phones in basic mode; the phone setup page |
| 8766 | HTTPS | Phones (the installed app) |

Both listen on all network interfaces. On Windows, allow Python on **Private** networks only. To change a port, edit `config.json` and restart the hub; phones need the new address (scan the QR code again).
