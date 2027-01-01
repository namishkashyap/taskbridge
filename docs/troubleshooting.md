# Troubleshooting

Start with the **sync pill** at the top of the app. Tap it: it syncs now and shows what's wrong. Settings → **Sync** shows the full status.

## Android app

| Problem | Fix |
|---|---|
| **No "Download the app" button** on the setup page | It shows on Android when the PC has the app (the Windows installer includes it) and HTTPS is running. Open the page from the QR code again. You can also copy `Task-String-Android.apk` to the phone and open it. |
| Android won't install the APK | Allow your browser to install apps: Settings → Apps → your browser (e.g. Chrome) → **Install unknown apps** → Allow. Play Protect: **More details → Install anyway**. |
| "App not installed" when updating | The new APK was signed with a different key than the installed one (for example a CI build). Uninstall Task String on the phone, install the new APK, and pair again: your tasks come back from the PC. |
| **Open in the app** does nothing | Install the app first, then tap it again. Or open the app and type the PC's address and pairing code. |
| "certificate didn't match the QR code" | The phone reached a different device than your PC, or the PC's Task String data was reset. Make sure you are on your own Wi-Fi and scan a fresh QR code. |
| "certificate doesn't match the one this phone was paired with" | The PC made a new certificate authority (its `certs` folder was deleted, or Task String was reinstalled with new data). Pair again from the QR code. |
| "only connects to a PC on your home network" | The app only talks to private addresses (`192.168.x.x`, `10.x.x.x`, `172.16–31.x.x`, `100.64–127.x.x`, `*.local`). Use the address shown on the PC. |
| No morning notification | Allow notifications for Task String (Android settings → Apps → Task String → Notifications). Check the brief is on (on the PC: Settings → Morning brief) and **Morning brief as a notification on this phone** is on in the app. On Xiaomi/Huawei/Samsung power-saving modes, set Task String's battery usage to **Unrestricted**. The app learns the brief time from the PC when it syncs, so open it once after changing the time. |
| Widget shows old tasks | It shows what the phone last synced. Open the app once on your Wi-Fi; the widget updates right after. |
| **Read my day** says the phone has no text-to-speech voice | Install **Speech Services by Google** from the Play Store (or another text-to-speech app), then pick it in Android Settings → System → Languages → Text-to-speech output. |

## Phone browser / iPhone

| Problem | Fix |
|---|---|
| **Offline** while at home | Is the PC on and Task String running? (`python hub/server.py --info` on the PC tells you.) Are both on the **same** network? Guest Wi-Fi and routers with **AP/client isolation** block devices from seeing each other; use the main network or the phone's hotspot. |
| **Pair again** | The pairing code isn't accepted (it was changed with `--new-key`, or mistyped). On the PC: Settings → Connect a phone → scan the QR code again, or type the code in the phone's Settings → Sync. |
| Setup page's **Check** stays red | The certificate isn't trusted yet. Android: install it as a **CA certificate** (not a VPN/app or Wi-Fi certificate). iPhone: after installing the profile, also switch it on in Settings → General → About → **Certificate Trust Settings**. |
| "Your connection is not private" | Same as above, or the PC's address changed and the phone opened an old one. Scan the QR code again. |
| Worked yesterday, offline today | The PC probably got a new IP address. Give the PC a fixed address in your router (**DHCP reservation**), or enter the new address in the phone's Settings → **PC address**, e.g. `https://192.168.1.20:8766`. |
| Mic button says it needs HTTPS or internet | Use the secure address (setup step 2). Chrome's speech recognition needs internet; the keyboard's mic key works offline. |
| iPhone home-screen app isn't paired | iPhone gives home-screen apps separate storage. Add it to the Home Screen from the page opened by **Open Task String** (setup step 2), so the pairing is carried over. Or enter the code in the app's Settings. |
| Tasks missing on one device | Settings → Sync → **Download everything again**. |

## Phone and PC don't find each other

Check these in order:

1. **Both have version 1.2.0 or newer** (Settings, at the bottom). Older versions don't look for each other.
2. **Task String runs on the PC.** You see its icon near the clock (maybe behind the **^** arrow).
3. **The firewall lets the phone in.** If the PC's page shows a firewall card, press its button and click **Yes** when Windows asks. The phone says so too: "Found …, but Windows blocks the connection".
4. **Same network.** Not the guest Wi-Fi, and no VPN on the phone or the PC. Mobile data alone doesn't work.
5. **The Wi-Fi lets devices talk to each other.** Guest, office, hotel and some mesh networks don't ("AP isolation", "client isolation"). Switch that off in the router, or turn on the phone's **hotspot** and connect the PC to it.
6. **Another antivirus or firewall** (Norton, McAfee, Kaspersky ...) has its own list of allowed programs: allow `pythonw.exe` from the Task String folder.

A network cable on the PC and Wi-Fi on the phone is fine if both go to the same router.

## PC

| Problem | Fix |
|---|---|
| "Windows protected your PC" when running the installer | The installer isn't code-signed. Click **More info → Run anyway**. |
| Installer: "Another copy of Task String is still running" | You used the zip version before and it's still running. Close it (its `Uninstall TaskBridge.bat`, or end **pythonw.exe** in Task Manager), then click **Retry**. Your tasks aren't lost: the Task String page on the PC and your phone send them to the new version when they connect. |
| Installer: "Error opening file for writing" | Task String was still closing. Click **Retry**. |
| Phone can't connect after installing | See [Phone and PC don't find each other](#phone-and-pc-dont-find-each-other). The installers of 1.1.0 and 1.1.1 didn't add the firewall rule: install 1.2.0 or newer. |
| Doesn't open when I sign in | Check the Startup folder (Win+R → `shell:startup`) has **Task String**. Setting *When I sign in / unlock my PC* must not be **Never**. With **First time each day** it opens only once a day. |
| Doesn't open on unlock / wake | Check Task Scheduler → **TaskBridge (show tasks on unlock)**. If it's missing, Windows refused to create it: the installer's details say "Could not add the unlock/wake task". Run the installer again; for the zip version, run `Install on Windows.bat` again (or as administrator). |
| "Windows protected your PC" (zip version) | Click **More info → Run anyway**, or before unzipping: right-click the zip → Properties → **Unblock**. |
| Python not found (source checkout) | Install Python 3 from python.org with **Add python.exe to PATH**, or use the Windows download, which includes Python. |
| Firewall blocks the phone | Press the firewall button on Task String's page on the PC, or run the installer again with **Let my phone connect over Wi-Fi** ticked. |
| Port 8765, 8766 or 8767 already in use | Another program uses it. Change `httpPort` / `httpsPort` (or `discoveryPort`, but then the app can't find the PC by asking and only tries addresses) in `config.json` in the [data folder](configuration.md#the-data-folder) and restart; scan the QR code again on the phone. |
| Opens in a browser tab, not a window | The app window needs Chrome or Edge installed. Also check `appWindow` is `true` in `config.json`. |
| macOS: doesn't start at login | Keep the folder out of Desktop/Documents/Downloads (macOS privacy protection), re-run the installer. |

## Morning brief

| Problem | Fix |
|---|---|
| No notification | Is the ntfy address set, and is the phone subscribed to exactly the same topic? Tap **Send a test brief**. The PC needs internet to reach ntfy.sh. |
| Brief didn't arrive at 10:00 | The PC must be on (or wake within 3 hours of the brief time). Only one brief is sent per day. |

## Data

| Problem | Fix |
|---|---|
| Lost or broken tasks | Stop Task String and run `server.py --restore <data folder>/backups/tasks-<date>.json`. See [configuration.md](configuration.md#command-line). |
| Lost phone | Run `server.py --new-key`, restart Task String, pair your other devices again. |
| Move to a new PC | Install Task String there and copy the old data folder into place before the first start. |

## Logs

The hub writes `taskbridge.log` in the [data folder](configuration.md#the-data-folder) (`%APPDATA%\TaskBridge` with the Windows installer). Include it (remove anything private) when reporting a bug.
