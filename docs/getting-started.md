# Getting started

Setting up TaskBridge takes about five minutes: install the hub on your PC, then connect your phone once.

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
| PC | Windows 10/11, macOS or Linux. **Python 3.8 or newer** (already included in the Windows download). |
| Browser on the PC | Chrome or Edge recommended (opens as its own app window). Firefox and Safari work in a normal tab. |
| Phone | Android (Chrome) or iPhone (Safari), on the same Wi-Fi/LAN as the PC. |
| Network | Any local network: home Wi-Fi, the phone's hotspot, USB tethering or office LAN. Internet is **not** required. |

## 2. Install on Windows

1. Download **`TaskBridge-<version>-Windows.zip`**.
   - If Windows marks the file as downloaded from the internet: right-click the zip → **Properties** → tick **Unblock** → **OK**.
2. Unzip it into a **permanent** folder, for example `D:\Personal work project\taskbridge` or `Documents\taskbridge`.
   Don't run it from inside the zip or from the Downloads preview.
3. Double-click **`Install on Windows.bat`**. If you see "Windows protected your PC", click **More info → Run anyway**.

The installer (no administrator rights needed):

| Step | What it sets up |
|---|---|
| Python | Uses the bundled `python\` folder, or an installed Python 3.8+ |
| Start at sign-in | A shortcut in your Startup folder runs the hub in the background |
| Show tasks on unlock / wake | A Task Scheduler task "TaskBridge (show tasks on unlock)" |
| Desktop shortcut | **TaskBridge** on your desktop |
| Start now | Starts the hub and opens TaskBridge |

4. If Windows Firewall asks whether Python may use the network, allow **Private networks** only.
   Make sure your home Wi-Fi is set to *Private* (Settings → Network & internet → Wi-Fi → your network → Private).

**Try without installing:** double-click **`Start TaskBridge.bat`**. TaskBridge runs while that window stays open.

**From a source checkout** (no bundled Python): install Python from <https://www.python.org/downloads/> with "Add python.exe to PATH" ticked, then run `Install on Windows.bat`.

## 3. Install on macOS

1. Install Python 3 from <https://www.python.org/downloads/>.
2. Put the `taskbridge` folder in your **home folder**, for example `~/taskbridge`.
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

1. On the PC, open TaskBridge → **Settings** (top-right) → **Connect your phone**.
2. Scan the **QR code** with the phone's camera. The setup page opens on the phone.
3. Follow the three steps on the phone:

   **Step 1: Trust your PC.** Download the certificate and install it.

   | Android | iPhone |
   |---|---|
   | Tap **Download certificate**. Open Settings and search for "CA certificate" (or Security → More security settings → Encryption & credentials → Install a certificate) → **CA certificate** → Install anyway → pick `TaskBridge-CA.crt` from Downloads. Wording varies by phone. | Open the page in **Safari**, tap **Download certificate** → Allow. Settings → **Profile Downloaded** → Install. Then Settings → General → About → **Certificate Trust Settings** → switch on **TaskBridge Local CA**. |

   Tap **Check** on the setup page. It turns green when the phone trusts your PC.

   **Step 2: Open TaskBridge.** The link already contains your pairing code.

   **Step 3: Add to Home Screen.** Android: Chrome menu ⋮ → **Install app** / **Add to Home screen**. iPhone: Share → **Add to Home Screen**.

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
| Windows | Double-click **`Uninstall TaskBridge.bat`** (removes auto-start, the unlock task and the desktop shortcut, and stops the hub) |
| macOS | `launchctl unload ~/Library/LaunchAgents/com.taskbridge.hub.plist && rm ~/Library/LaunchAgents/com.taskbridge.hub.plist` |
| Linux | `rm ~/.config/autostart/taskbridge.desktop ~/.local/share/applications/taskbridge.desktop` |

Your tasks stay in the `data` folder. Delete the whole `taskbridge` folder to remove everything.
On the phone, remove the home-screen app and (optionally) the **TaskBridge** certificate.
