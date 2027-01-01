# Getting started

Setting up TaskBridge takes about five minutes: install it on your PC, then connect your phone once.

- [1. Requirements](#1-requirements)
- [2. Install on Windows](#2-install-on-windows)
- [3. Install on macOS](#3-install-on-macos)
- [4. Install on Linux](#4-install-on-linux)
- [5. Connect your phone](#5-connect-your-phone)
- [6. Check that it works](#6-check-that-it-works)
- [7. Uninstall](#7-uninstall)

## 1. Requirements

| | Needs |
|---|---|
| PC | Windows 10/11 (64-bit), macOS or Linux. On Windows and macOS 14 or newer nothing else is needed; on Linux, **Python 3.8 or newer**. |
| Browser on the PC | Chrome or Edge recommended (opens as its own app window). Firefox and Safari work in a normal tab. |
| Phone | **Android 6 or newer** (TaskBridge app), or **iPhone** (Safari, added to the Home Screen). On the same Wi-Fi/LAN as the PC. |
| Network | Any local network: home Wi-Fi, the phone's hotspot, USB tethering or office LAN. Internet is **not** required. |

## 2. Install on Windows

1. Download **`TaskBridge-Setup-<version>.exe`** and double-click it.
2. If you see **"Windows protected your PC"**, click **More info → Run anyway**. (The installer isn't code-signed, so Windows doesn't recognise it yet.)
3. Click through the installer. No administrator rights are needed. On the **Choose Components** page you can switch off any of these:

| Option | What it sets up |
|---|---|
| TaskBridge | The app, its own Python and the Android app for your phone, in `%LOCALAPPDATA%\Programs\TaskBridge`. A **TaskBridge** entry in the Start menu. |
| Start TaskBridge when I sign in | A shortcut in your Startup folder that starts TaskBridge in the background |
| Show my tasks when I unlock or wake the PC | A Task Scheduler entry "TaskBridge (show tasks on unlock)" |
| Desktop shortcut | **Task String** on your desktop |
| Let my phone connect over Wi-Fi | A Windows Firewall rule, so your phone can reach the PC. Windows asks for permission once: click **Yes**. |

4. Leave **Open TaskBridge now** ticked on the last page and click **Finish**.

Your tasks and settings are kept in `%APPDATA%\TaskBridge`. Updating means running a newer installer; your tasks stay.

**Silent install** (for scripts): `TaskBridge-Setup-<version>.exe /S` installs with all options except the firewall rule and starts TaskBridge in the background.

**Prefer a zip?** `TaskBridge-<version>-Windows.zip` still works: unzip it to a permanent folder and double-click **`Install on Windows.bat`**. Don't use both: uninstall one first.

## 3. Install on macOS

1. Unzip `Task-String-<version>-Mac-Apple-silicon.zip` (M1 and later) or `Task-String-<version>-Mac-Intel.zip`.
2. Move **Task String** into **Applications**.
3. The app is not registered with Apple, so macOS would refuse it. In Terminal, once:

   ```bash
   xattr -cr "/Applications/Task String.app"
   ```

4. Open it. If macOS asks, allow the local network and incoming connections: your phone needs them.

Closing the window leaves Task String in the menu bar. **Settings → Start with this Mac** starts it when you log in.

### An older Mac

The page also runs with Python, in a browser:

1. Install Python 3 from <https://www.python.org/downloads/>.
2. Download `TaskBridge-<version>.zip` and put the `taskbridge` folder in your **home folder**, for example `~/taskbridge`.
   Not in Desktop, Documents or Downloads: macOS stops background apps from reading those folders.
3. In Terminal:

   ```bash
   bash ~/taskbridge/scripts/macos/install.sh
   ```

This adds a LaunchAgent (`com.taskbridge.hub`) so the hub starts when you log in, then opens TaskBridge.
To also show your tasks when the Mac wakes, the installer prints optional `sleepwatcher` instructions.

## 4. Install on Linux

```bash
bash ~/taskbridge/scripts/linux/install.sh
```

This adds `~/.config/autostart/taskbridge.desktop` (start at login) and an app-menu entry.

## 5. Connect your phone

Do this once per phone. The phone and the PC must be on the **same network**. No Wi-Fi? Turn on the phone's **hotspot** and connect the PC to it.

### Android: the TaskBridge app

1. Install the app, in one of two ways:
   - Copy `TaskBridge-<version>.apk` to the phone and tap it, or
   - on the PC open TaskBridge → **Settings** (top-right) → **Connect your phone**, scan the **QR code** with the phone's camera and tap **Download the app**.
   - Android asks to allow installs from that app: tap **Settings** → switch on **Allow from this source** → go back → **Install**.
   - If **Play Protect** warns about an unknown app, tap **More details → Install anyway**. The app comes from you, not the Play Store, so Google doesn't know it.
2. **Open the app.** It finds your PC by itself, and the PC shows a notification that your phone is available.
3. Press **Connect** on both, in any order. (On the PC, clicking the notification counts as Connect.) Both screens show the same 4-digit number; if they differ, it isn't your device, so choose **Not now**.
4. Allow **notifications** when asked, for the morning brief.
5. Optional: long-press the home screen → **Widgets** → **TaskBridge · Today** for today's tasks on your home screen.

You do this once. After that they connect by themselves whenever they're on the same network, also when the PC's address changes.

**Phone doesn't find the PC?** See [troubleshooting](troubleshooting.md#phone-and-pc-dont-find-each-other). You can always connect by hand: scan the QR code and tap **Open in the app**, or tap **Connect by hand instead** in the app and type the PC's address and pairing code.

### iPhone (and Android without the app)

On the PC, open TaskBridge → **Settings** (top-right) → **Connect your phone**, and scan the **QR code** with the phone's camera. The setup page shows three steps:

**Step 1: Trust your PC.** Download the certificate and install it.

| iPhone | Android |
|---|---|
| Open the page in **Safari**, tap **Download certificate** → Allow. Settings → **Profile Downloaded** → Install. Then Settings → General → About → **Certificate Trust Settings** → switch on **TaskBridge Local CA**. | Tap **Download certificate**. Open Settings and search for "CA certificate" (or Security → More security settings → Encryption & credentials → Install a certificate) → **CA certificate** → Install anyway → pick `TaskBridge-CA.crt` from Downloads. Wording varies by phone. |

Tap **Check** on the setup page. It turns green when the phone trusts your PC.

**Step 2: Open TaskBridge.** The link already contains your pairing code.

**Step 3: Add to Home Screen.** iPhone: Share → **Add to Home Screen**. Android: Chrome menu ⋮ → **Install app** / **Add to Home screen**.

> **Why a certificate?** Phones only allow offline start and the in-app mic on secure (`https://`) pages. TaskBridge makes its own small certificate authority on your PC, and it is **restricted to home-network addresses**, so it can't be used to impersonate real websites. See [security.md](security.md).
>
> **Prefer not to install it?** Choose **basic mode** on the setup page. Sync still works, but the app only opens while the PC is reachable, and you use the keyboard's mic for voice.

## 6. Check that it works

- The pill at the top shows **Synced just now** on both devices.
- Add a task on the phone; it appears on the PC within a few seconds (or tap the pill to sync now).
- Turn on airplane mode on the phone, add a task, turn it off: the pill goes from **Offline · 1 saved here** to **Synced**.

Problems? See [troubleshooting.md](troubleshooting.md).

## 7. Uninstall

| | |
|---|---|
| Windows (installer) | Settings → Apps → **TaskBridge** → Uninstall. It asks whether to delete your tasks too (default: keep them in `%APPDATA%\TaskBridge`). |
| Windows (zip) | Double-click **`Uninstall TaskBridge.bat`**. Your tasks stay in the `data` folder; delete the folder to remove everything. |
| macOS | `launchctl unload ~/Library/LaunchAgents/com.taskbridge.hub.plist && rm ~/Library/LaunchAgents/com.taskbridge.hub.plist` |
| Linux | `rm ~/.config/autostart/taskbridge.desktop ~/.local/share/applications/taskbridge.desktop` |
| Android | Uninstall the TaskBridge app like any app. |
| iPhone | Remove the home-screen app and (optionally) the **TaskBridge** certificate profile. |
