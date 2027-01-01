# Configuration

Most settings are changed in the app (**Settings**). This page lists everything, including what lives in files.

In this page, **`<data>`** is the data folder:

| How Task String was installed | Data folder |
|---|---|
| Windows installer | `%APPDATA%\TaskBridge` (for example `C:\Users\you\AppData\Roaming\TaskBridge`) |
| Zip download / source checkout | `data\` inside the Task String folder |
| Any, with `TASKBRIDGE_DATA` set | That folder |

## Where settings live

| Setting | Stored | Shared by all devices? |
|---|---|---|
| Morning brief, reminders, ntfy address, open-on-sign-in | `<data>/config.json` on the PC | Yes |
| Ports, pairing code, app-window mode | `<data>/config.json` on the PC (edit the file) | Yes |
| Device name, voice language, PC address, pairing code entered | The browser's local storage on each device (in the Android app: the app's own storage) | No |
| Android: morning brief notification on this phone, the PC's pinned certificate | The Android app's private storage | No |

## `<data>/config.json`

Created on first run. Stop the hub before editing it by hand, then start it again.

| Key | Default | Values | Meaning |
|---|---|---|---|
| `httpPort` | `8765` | port | Plain HTTP: the PC's own browser (`http://localhost:8765`), basic mode and the phone setup page |
| `httpsPort` | `8766` | port | HTTPS for phones |
| `discoveryPort` | `8767` | UDP port | Where phones ask for the PC. The Android app always asks on 8767. |
| `syncKey` | random | `XXXX-XXXX-XXXX` | The pairing code. Change it with `--new-key`, not by hand. |
| `openOnSignIn` | `"daily"` | `daily`, `always`, `never` | Open the dashboard on sign-in / unlock / wake |
| `openAs` | `"app"` | `app`, `page` | On Windows: open the Windows app or the page |
| `appWindow` | `true` | bool | The page opens as a Chrome/Edge app window instead of a browser tab |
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

With the Windows installer, use the launcher instead (it runs the bundled Python without a console window, so options that print something, like `--info`, show nothing; use the second form for those):

```
"%LOCALAPPDATA%\Programs\TaskBridge\TaskBridge.exe" [option]
"%LOCALAPPDATA%\Programs\TaskBridge\python\python.exe" "%LOCALAPPDATA%\Programs\TaskBridge\hub\server.py" [option]
```

`TaskBridge.exe` with no option is the same as `--detach --open` (what the Start menu and desktop shortcuts do); `TaskBridge.exe --background` is the same as `--detach` (used at sign-in and on unlock/wake). Any other options are passed to `server.py` unchanged.

| Option | What it does |
|---|---|
| *(none)* | Start the hub in this window; open the dashboard per `openOnSignIn` |
| `--open` | Start (or reuse a running hub) and open the dashboard now |
| `--no-open` | Start without ever opening a window from this run |
| `--detach` | Make sure a hub is running in the background, open the dashboard per policy, then exit. Used by the auto-start shortcut and the unlock/wake task. |
| `--info` | Print the addresses, phone setup link and pairing code, then exit |
| `--stop` | Stop the hub running on this PC. Exit code **0**: stopped, or wasn't running. **1**: it didn't stop. **3**: a *different* copy of Task String (another data folder, so another pairing code) is running on the port and can't be stopped from here. The Windows installer uses this before updating. |
| `--new-key` | Make a new pairing code. Restart the hub; every device must pair again. |
| `--restore FILE` | Put a backup (for example `<data>/backups/tasks-2026-12-01.json`) back as the task list. Stop the hub first. The replaced file is kept as `backups/pre-restore-<time>.json`. Devices then send the hub everything they have, and the newest version of each task wins, so restoring recovers lost tasks without deleting newer work. |
| `--version` | Print the version |

Only one hub runs at a time. Starting another one detects the running hub and just opens the dashboard if asked.

## Environment variables

| Variable | Meaning |
|---|---|
| `TASKBRIDGE_DATA` | Use this folder for data instead of the default (see the table at the top) |

A copy is treated as installed when an `installed` file sits next to `hub/` (the Windows installer creates it); it then uses the per-user folder (`%APPDATA%\TaskBridge` on Windows, `~/Library/Application Support/TaskBridge` on macOS, `$XDG_DATA_HOME/taskbridge` or `~/.local/share/taskbridge` on Linux). Otherwise it uses `data/`, and if the project folder isn't writable, it falls back to `~/TaskBridge-data`.

## The data folder

```
<data>/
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

`data/` is excluded from git. Back the data folder up like any personal file. Copying it to a new PC (before Task String's first start there) moves everything, including pairings.

## Ports and firewall

| Port | Protocol | Who connects |
|---|---|---|
| 8765 | HTTP | This PC's browser; phones in basic mode; the phone setup page, the Android app download (`/TaskBridge.apk`) and the CA certificate (`/ca.crt`) |
| 8766 | HTTPS | Phones (the Android app and the home-screen app) |
| 8767 | UDP | The Android app looking for the PC. The hub also sends a short message to the local network every 5 seconds: its name, ports, version and certificate fingerprint. |

They listen on all network interfaces. On Windows, the installer's "Let my phone connect over Wi-Fi" option (or the firewall button on Task String's page) adds inbound rules named **Task String** for `python\pythonw.exe`: private and domain networks, and on public networks only devices in the same local network. The uninstaller removes them. To change a port, edit `config.json` and restart the hub; phones need the new address (scan the QR code again).
