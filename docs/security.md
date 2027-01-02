# Security and privacy

## What stays where

| Data | Where | Leaves your network? |
|---|---|---|
| Tasks | `tasks.json` in the PC's [data folder](configuration.md#the-data-folder), and a copy on each device (browser storage, or the Android app's private storage) | No |
| Texts and links sent between devices | `state.json` on the PC, until picked up, at most 7 days | No |
| Settings, pairing code | `config.json` on the PC; the code is also stored on each paired device | No |
| Certificate authority key | `certs/ca.key` on the PC | No, never sent anywhere |
| Morning brief and reminders | Sent to the ntfy address you enter | **Yes, only if you turn on ntfy** |
| Voice input | Processed by the browser's speech service (Google in Chrome, Apple in Safari), or in the Android app on the phone itself (TinyASR: English, Spanish, Italian, Portuguese). Other languages in the app use the phone's speech recognizer | Android app in those four languages: no, and the sound is not kept. Otherwise it depends on the service: Chrome's and Safari's usually go online; Android's can run offline if offline speech is installed. The keyboard mic follows your keyboard's settings. |

Task String has no account and no analytics.

**Updates.** The Android app, the installed Windows app and the Mac app read a small list from this project's GitHub releases about every 6 hours and when you open the app, and download a new version from there. GitHub sees your internet address, as with any visit; nothing about you, your devices or your tasks is sent. The list must name a file of the same releases, and its size and SHA-256 must match. Android also refuses an app signed with another key. Who can push to this repository can change what is installed, so protect that GitHub account well. Settings → **Updates** → *Update by itself* turns the looking off. Copies you build without a GitHub address never look.

## Threat model

Task String is designed for a home or small-office network. It protects against:

| Threat | Protection |
|---|---|
| Another device on the Wi-Fi reading or changing your tasks | Every API call that reads or changes data needs the **pairing code** (12 characters from a 31-character alphabet, about 59 bits). |
| Guessing the pairing code | After **20 wrong codes in 10 minutes**, that IP address is blocked until the window passes. Codes are compared in constant time. |
| A website you visit stealing the pairing code from the hub | `/api/pairinfo` (the only route that reveals the code) answers only when **both** the connection comes from `127.0.0.1`/`::1` **and** the `Host` header is `localhost`/`127.0.0.1`. That blocks other devices and DNS-rebinding attacks. It sends no CORS headers, so other websites can't read it. |
| Eavesdropping on the phone's traffic | The phone app uses **HTTPS** (port 8766) with a certificate from your own CA. |
| Someone on the Wi-Fi pretending to be your PC to the Android app | The app **pins your PC's CA**: when pairing from the QR code it downloads `ca.crt` and accepts it only if its SHA-256 matches the fingerprint in the QR code (which the PC shows on its own screen). After that, HTTPS to the hub trusts only that CA, never the phone's system certificates. Pairing by typing the address trusts the CA on first use. |
| Someone on the Wi-Fi getting in between while phone and PC connect automatically | The phone gets the pairing code only over HTTPS, and only after **Connect was pressed on both**. Both screens show a 4-digit number computed from the PC's certificate and random values of both sides. The phone commits to its random value before it sees the PC's, so a device in between can't steer the numbers: it has a 1 in 10,000 chance per attempt that they match. **This only protects you if you compare the numbers.** |
| Strangers asking to connect | They only show up as a card with their name. The PC notifies at most once in 2 minutes per phone (10 minutes after **Not now**), keeps at most 8 waiting phones and accepts 20 requests a minute per address. Connection requests from outside private address ranges are refused. |
| The Android app being used to reach other servers | The app's page has a Content-Security-Policy with `connect-src 'none'`; all network traffic goes through the app's Java code, which only connects to private-network addresses, and does not follow redirects. The app loads only its own bundled files. |
| Misuse of the CA you installed on your phone | The CA has a critical **name constraint**: it can only vouch for `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10` (Tailscale/CGNAT), `127.0.0.0/8`, `localhost` and `*.local`. Even with the key, nobody could make a certificate your phone accepts for a real website. It also has `pathlen 0` (can't create sub-CAs). |
| Malicious input in synced data | The hub keeps only known fields, with type, format and length checks. The app escapes all text before showing it, and pages are served with a strict Content-Security-Policy (`script-src 'self'`, `object-src 'none'`). |
| Reading files outside the app folder | Static files are served only from `web/` after resolving the real path; `..` tricks return 404. |
| Huge requests | Request bodies over 5 MB are refused. |

Out of scope:

- Someone with access to your **PC account** can read `data/` (tasks, pairing code, CA key). Use a password on your PC account.
- Someone with your **unlocked phone** can open the app.
- **Being visible.** Everyone on the same network can see that this PC runs Task String, with its computer name and version. While the Android app is looking for a PC (when it's open and not connected, about every 15 minutes in the background until you connect, and when a connected PC stops answering), it sends the phone's name, for example "Pixel 8", to the Wi-Fi it's on. **Use on this device only for now** stops the background search.
- **Basic mode** and the PC-local address use plain HTTP. On the PC that's `localhost` only. In basic mode, the pairing code and tasks cross your Wi-Fi unencrypted, protected only by your Wi-Fi's own encryption.
- Data in the browser's storage on each device is not separately encrypted (Android encrypts app storage when the phone is locked with a PIN).
- The Android app and the Windows installer are **not code-signed by a known publisher**, so Android (Play Protect) and Windows (SmartScreen) warn before installing. Only install them from your own build or your own PC's setup page.

## The local certificate authority

- Created once on the PC: RSA-2048, SHA-256, valid 10 years, subject "TaskBridge Local CA (<PC name>)".
- Server certificate: RSA-2048, valid 397 days, for `localhost`, `<pc-name>.local`, `127.0.0.1` and the PC's private IP addresses (up to 16, so home Wi-Fi and hotspot addresses both work). Renewed automatically 30 days before expiry, or when the PC gets a new address.
- All of it is generated by the hub in pure Python (`hub/server.py`, class `Certs`), with keys from the operating system's secure random generator. The CA key file is created with owner-only permissions on macOS/Linux.

## The Android app and the Windows installer

- **APK signing.** `scripts/build/build_android.py` signs the APK (v1 + v2 + v3 signatures) with a key it creates on the first build in `android/signing/` (ignored by git). Android only installs an update over the installed app if it is signed with the **same key**, so keep that folder private and backed up. Losing it means uninstalling the app and pairing again (tasks come back from the PC).
- **Android permissions:** Internet (to reach your PC), network state and Wi-Fi multicast (to find your PC on the Wi-Fi), notifications (morning brief, reminders), start at boot (to re-schedule them), exact alarms (so they come on the minute: `USE_EXACT_ALARM` on Android 13+, `SCHEDULE_EXACT_ALARM` on Android 12). Installing apps, to update itself (Android asks you once; without it you get a notification and nothing else changes). Microphone, asked for at the first voice note and used only while the **Listening** sheet is open. No location, contacts or storage permission.
- **Windows installer** installs per user, without administrator rights. The only elevated step is the optional firewall rule (Windows asks), which allows `python\pythonw.exe` on private and domain networks, and on public networks only for devices in the same local network. On a café or hotel Wi-Fi those are the other guests: they still need the pairing code, or your press on Connect. If you don't want that, quit Task String from its icon near the clock while you are there.
- The Windows Python in the installer is the official package from NuGet, with its SHA-256 pinned in `scripts/build/build_release.py`.

## Good practice

| Do | Why |
|---|---|
| Keep the data folder private and out of shared/cloud folders | It contains your tasks, the pairing code and the CA key |
| Allow Python on **Private** networks only (Windows firewall) | The hub doesn't need to be reachable on public Wi-Fi |
| Use a long, random ntfy topic, or your own ntfy server | ntfy topics on ntfy.sh are readable by anyone who knows the name |
| Run `python hub/server.py --new-key` if a device is lost | Old devices can no longer sync; pair your current devices again |
| If `certs/ca.key` may have leaked | Delete the `certs` folder, restart the hub (a new CA is made), remove the old "TaskBridge Local CA" from your phones and install the new one; pair the Android app again |

## Reporting a problem

See [SECURITY.md](../SECURITY.md).
