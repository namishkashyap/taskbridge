# Sync protocol and HTTP API

## Goals

- Every device works fully offline and syncs whenever it can reach the hub.
- Changes to **different** tasks never conflict.
- If the **same** task is changed on two devices while apart, every device ends up with the same result.
- Syncing is incremental: a device downloads only what changed since its last sync.

## Algorithm

### Versions

- Each task carries `updatedAt` (epoch ms) and `device` (id of the device that made the change).
- Task A is newer than B if `(A.updatedAt, A.device) > (B.updatedAt, B.device)`, compared as a tuple. The device id breaks exact ties, so the outcome is the same everywhere.
- **Clock skew:** each device estimates its offset from the hub's clock using the round trip of each sync (`serverTime − midpoint of request`, only if the round trip took under 3 s). Timestamps are made with the adjusted clock.
- **Monotonic edits:** a new edit gets `updatedAt = max(now, previous updatedAt + 1)`, so an edit always beats the version it was made from, even if the clock went backwards.

### Hub state

| Field | Meaning |
|---|---|
| `seq` | Counter that goes up by one every time the hub accepts a change |
| `task._seq` | The `seq` value when that task last changed on the hub |
| `epoch` | Random id of this data set. A new one is made when `tasks.json` is created from scratch or restored from a backup with `--restore`. |

### One sync round

```
Device                                          Hub
  │  POST /api/sync                               │
  │  { deviceId, epoch, since: lastSeq,           │
  │    changes: [dirty tasks] }  ───────────────► │  for each change: keep it if newer than the hub's copy
  │                                               │  (assign _seq = ++seq)
  │                                               │
  │ ◄───────────────  { epoch, seq, serverTime,   │  return tasks with _seq > since,
  │                     tasks: [...] }            │  plus every task the device just sent
  │                                               │
  │  for each returned task: keep it if newer     │
  │  than the local copy                          │
  │  clear "dirty" for sent tasks not edited      │
  │  again during the request                     │
  │  lastSeq = seq                                │
```

Notes:

- The hub always returns the tasks the device sent, so a device whose change **lost** a conflict learns the winning version in the same round.
- A task edited again while the request was in flight stays dirty and goes in the next round.
- **Deletes** are tombstones (`deleted: true`), synced like any other change, so a deleted task never comes back from another device.
- **Epoch change:** if the device's `epoch` differs from the hub's (backup restored with `--restore`, data folder deleted, new PC), the hub answers with *all* tasks and the device marks *all* of its own tasks dirty and syncs again. The newest version of each task survives on both sides.

### When devices sync

As soon as something changes: a visible page keeps a `POST /api/live` open. Right after a change (debounced); with a PC older than 1.6.0 every 3 s on the PC's page and every 8 s on phones while the app is visible, about every 15 minutes in the background (Android app on Wi-Fi), when the app gets focus or becomes visible, when the network comes back, and when the user taps the sync pill.

### Example conflict

| Time | PC (offline) | Phone (offline) |
|---|---|---|
| 10:00 | renames "Pay rent" → "Pay rent (PC)" | |
| 10:05 | | renames "Pay rent" → "Pay rent (phone)" |
| 10:10 | syncs: hub takes the PC version | |
| 10:11 | | syncs: phone's 10:05 version is newer → hub takes it, phone keeps it |
| 10:12 | next sync: PC gets "Pay rent (phone)" | |

## HTTP API

Base URLs: `http://localhost:8765` on the PC, `https://<pc-ip>:8766` from the phone (also `http://<pc-ip>:8765` in basic mode).

### Authentication

Send the pairing code in the `X-TaskBridge-Key` header. Dashes and case are ignored (`ABCD-EFGH-JKMN` = `abcdefghjkmn`). The code is compared in constant time. After **20 wrong codes from one IP address in 10 minutes**, that address gets `401` for every request until the window passes.

### `GET /api/ping`

No authentication. Used by the app and the setup page to check the hub is reachable.

```json
{ "app": "taskbridge", "version": "1.0.0", "name": "MY-PC", "paired": true }
```

`paired` is `true` only if a correct `X-TaskBridge-Key` was sent.

### `POST /api/sync`

Authenticated. Request:

```json
{
  "deviceId": "c06da138…",
  "epoch": "1bb37301500198fe",
  "since": 41,
  "changes": [ { "id": "…", "title": "…", "updatedAt": 1797357281196, "device": "c06da138…", "...": "..." } ]
}
```

Response `200`:

```json
{ "epoch": "1bb37301500198fe", "seq": 43, "serverTime": 1797357282001, "tasks": [ … ] }
```

Input is cleaned before it is stored: unknown fields are dropped, `title` is cut to 500 characters and `notes` to 5,000, `due`/`time` must match `YYYY-MM-DD`/`HH:MM`, `status` and `priority` fall back to `todo`/`normal`, and a task without a valid `id` (1–64 characters) or `updatedAt` is ignored. Request bodies over 5 MB are refused.

`by` says who added the task: a device id, `pc` for the apps on the PC itself, or empty when nobody knows (tasks from before 1.8). The hub settles it when it first sees a task and keeps it through later changes, so apps that do not know the field do no harm. The next task of a repeating one gets the same `by`.

### `GET /api/config` and `POST /api/config`

Authenticated. Reads or changes the shared settings. Only these fields are accepted; invalid values are ignored:

| Field | Type / check |
|---|---|
| `openOnSignIn` | `daily` \| `always` \| `never` |
| `appWindow` | bool |
| `digestEnabled` | bool |
| `digestTime` | `HH:MM`, 24-hour |
| `openDashboardAtDigest` | bool |
| `ntfyUrl` | empty, or an `http(s)://` URL |
| `remindTimedTasks` | bool |

Returns the current values of those fields.

### `POST /api/test-brief`

Authenticated. Sends the morning brief to the ntfy address now. Returns `{ "ok": true, "info": "HTTP 200" }`.

### `POST /api/shutdown`

Authenticated, **and** only from the PC itself (same check as `/api/pairinfo`, otherwise `403`). Stops the hub about 0.3 s after answering `{ "ok": true }`. Used by `server.py --stop` and the Windows installer.

### `GET /api/pairinfo`

**Only answered for requests from the PC itself** (client address `127.0.0.1`/`::1` **and** `Host: localhost`/`127.0.0.1`; anything else gets `403`). No CORS headers, so other websites can't read it. The PC's app uses it to pair itself and to draw the phone QR code.

```json
{
  "key": "ABCD-EFGH-JKMN", "name": "MY-PC", "https": true, "httpPort": 8765, "httpsPort": 8766,
  "caFingerprint": "<SHA-256 of the CA certificate, hex>", "apk": true, "version": "1.2.0",
  "localName": "my-pc.local",
  "addresses": [ { "ip": "192.168.1.20",
                   "setupUrl": "http://192.168.1.20:8765/phone#key=ABCD-EFGH-JKMN&fp=<fingerprint>",
                   "appUrl": "https://192.168.1.20:8766/#pair=ABCD-EFGH-JKMN",
                   "androidUrl": "taskbridge://pair?host=192.168.1.20&port=8766&http=8765&key=ABCD-EFGH-JKMN&fp=<fingerprint>&name=MY-PC" } ]
}
```

`androidUrl` (only when HTTPS is on) opens the Android app and pairs it: the app downloads `/ca.crt` over `http`, accepts it only if its SHA-256 equals `fp`, and from then on trusts only that CA for this hub. `apk` says whether the hub can serve the Android app.

### Finding the PC (UDP 8767)

The Android app sends `{"tb":1,"t":"who","id":"<device>","name":"Pixel 8"}` to the broadcast address. The hub answers the sender, and sends the same message to the network by itself every 5 seconds:

```json
{ "tb": 1, "t": "hub", "id": "2e8b818636d94565", "name": "MY-PC", "http": 8765, "https": 8766, "fp": "<SHA-256 of the CA certificate>", "v": "1.2.0" }
```

`id` is the start of `fp`. If nobody answers, the app tries `GET /api/ping` on the addresses of its own /24 network; the reply has the same data in `hub`. When the hub's messages arrive but its ports don't answer, the app reports that a firewall blocks the connection.

### `POST /api/pair/request`, `/reveal`, `/poll`

Connecting without a code. No key needed; **HTTPS and private addresses only**.

| Step | Phone sends | Hub answers |
|---|---|---|
| `request` | `device`, `name`, `commit` = SHA-256(`tb-commit\|nonce\|fp\|device`) | `id`, `secret`, `nonce` (the hub's) |
| `reveal` | `id`, `secret`, `nonce` (the phone's) | `ok`: whether it fits `commit` |
| `poll` (every second or so) | `id`, `secret`, `want` (Connect was pressed) | `state`, and `key` once both agreed |

States: `available`, `waiting` (phone agreed), `approved` (PC agreed), `connected`, `declined`, `gone`. The number on both screens is the first 8 bytes of SHA-256(`tb-number\|fp\|phone nonce\|hub nonce\|device`) modulo 10000. `fp` is the certificate each side really sees, so a device in between leads to different numbers.

### `POST /api/live`, `/api/look`, `/api/send`, `/api/send/got`

All need the key. `deviceId` is the device that asks; `pc` stands for the PC and is only accepted from the PC itself.

- `live` `{ deviceId, rev, wait }` answers when something is newer than `rev`, or after `wait` seconds (at most 25; 24 devices can wait at once). The reply has `rev`, `epoch`, `seq`, `name`, `devices`, `ids`, `look` and the `texts` for this device. A changed `seq` means: sync now.
- `ids` is `[ { id, code, name } ]`: every device that ever connected and `pc`, each with a number of 4 digits that no other one has. It is for people only and opens nothing. Kept in `state.json`.
- `look` `{ look: { name, colors: [6 hex colours], kit } }` stores what String Wall wears. `{ wish: name }` asks the wall for another theme; `/api/sync` passes it on as `wish: { name, at }`.
- `send` `{ to, text }` keeps a text (at most 5000 characters) for a device; `send/got` `{ deviceId, ids }` removes those it has picked up. At most 50 texts are kept, for 7 days, in `state.json`.

### `GET /api/nearby`, `POST /api/nearby/answer`, `POST /api/firewall`

Only from the PC itself (same check as `/api/pairinfo`); the two `POST`s also need the key. `nearby` lists waiting phones, connected phones and the state of the Windows firewall (`ok`, `missing`, `blocked`, `unknown`). `answer` takes `{ "id", "accept" }`. `firewall` asks Windows for permission and adds the rule.

### Other routes

| Route | What |
|---|---|
| `GET /` and static files | The app from `web/` (path traversal is blocked; `phone.html` is only served as `/phone`) |
| `GET /phone` | Phone setup page (with this PC's ports and name filled in) |
| `GET /ca.crt` | The certificate authority, for installing on phones (and for the Android app to pin) |
| `GET /TaskBridge.apk` | The Android app, if it is next to the hub (`android/TaskBridge.apk` in an installed copy or a zip, or `android/build/TaskBridge.apk` in a source checkout); otherwise `404`. Served as a download. |
| `GET /manifest.webmanifest[?pair=CODE]` | Web app manifest. With a valid `pair` code its `start_url` carries the code, so an iPhone home-screen app (which has separate storage from Safari) starts already paired. |

### Request bodies

`POST` bodies are JSON, at most 5 MB, with a `Content-Length` or chunked transfer encoding. The hub always reads the whole body before answering, so even a refused request gets a clean answer (`401`, `403`, …) rather than a reset connection.

### CORS

`/api/*` routes (except `/api/pairinfo`) send `Access-Control-Allow-Origin: *` and answer `OPTIONS` preflights, including `Access-Control-Allow-Private-Network`. This lets a device use a hub at a different address (Settings → PC address). Every `/api/*` route that reveals or changes data still needs the pairing code.
