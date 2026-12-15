# Troubleshooting

Start with the **sync pill** at the top of the app. Tap it: it syncs now and shows what's wrong. Settings → **Sync** shows the full status.

## Phone

| Problem | Fix |
|---|---|
| **Offline** while at home | Is the PC on and TaskBridge running? (`python hub/server.py --info` on the PC tells you.) Are both on the **same** network? Guest Wi-Fi and routers with **AP/client isolation** block devices from seeing each other; use the main network or the phone's hotspot. |
| **Pair again** | The pairing code isn't accepted (it was changed with `--new-key`, or mistyped). On the PC: Settings → Connect your phone → scan the QR code again, or type the code in the phone's Settings → Sync. |
| Setup page's **Check** stays red | The certificate isn't trusted yet. Android: install it as a **CA certificate** (not a VPN/app or Wi-Fi certificate). iPhone: after installing the profile, also switch it on in Settings → General → About → **Certificate Trust Settings**. |
| "Your connection is not private" | Same as above, or the PC's address changed and the phone opened an old one. Scan the QR code again. |
| Worked yesterday, offline today | The PC probably got a new IP address. Give the PC a fixed address in your router (**DHCP reservation**), or enter the new address in the phone's Settings → **PC address**, e.g. `https://192.168.1.20:8766`. |
| Mic button says it needs HTTPS or internet | Use the secure address (setup step 2). Chrome's speech recognition needs internet; the keyboard's mic key works offline. |
| iPhone home-screen app isn't paired | iPhone gives home-screen apps separate storage. Add it to the Home Screen from the page opened by **Open TaskBridge** (setup step 2), so the pairing is carried over. Or enter the code in the app's Settings. |
| Tasks missing on one device | Settings → Sync → **Download everything again**. |

## PC

| Problem | Fix |
|---|---|
| Doesn't open when I sign in | Check the Startup folder (Win+R → `shell:startup`) has **TaskBridge**. Setting *When I sign in / unlock my PC* must not be **Never**. With **First time each day** it opens only once a day. |
| Doesn't open on unlock / wake | The installer prints `[skip] Could not add the 'show on unlock' task` if Windows refused. Run `Install on Windows.bat` again; if it still fails, right-click → Run as administrator. Check Task Scheduler → **TaskBridge (show tasks on unlock)**. |
| "Windows protected your PC" | Click **More info → Run anyway**, or before unzipping: right-click the zip → Properties → **Unblock**. |
| Python not found (source checkout) | Install Python 3 from python.org with **Add python.exe to PATH**, or use the Windows download, which includes Python. |
| Firewall blocks the phone | Allow Python on **Private** networks; set your home Wi-Fi to *Private* in Windows network settings. |
| Port 8765 or 8766 already in use | Another program uses it. Change `httpPort` / `httpsPort` in `data/config.json` and restart; scan the QR code again on the phone. |
| Opens in a browser tab, not a window | The app window needs Chrome or Edge installed. Also check `appWindow` is `true` in `data/config.json`. |
| macOS: doesn't start at login | Keep the folder out of Desktop/Documents/Downloads (macOS privacy protection), re-run the installer. |

## Morning brief

| Problem | Fix |
|---|---|
| No notification | Is the ntfy address set, and is the phone subscribed to exactly the same topic? Tap **Send a test brief**. The PC needs internet to reach ntfy.sh. |
| Brief didn't arrive at 10:00 | The PC must be on (or wake within 3 hours of the brief time). Only one brief is sent per day. |

## Data

| Problem | Fix |
|---|---|
| Lost or broken tasks | Stop TaskBridge and run `python hub/server.py --restore data/backups/tasks-<date>.json`. See [configuration.md](configuration.md#command-line). |
| Lost phone | Run `python hub/server.py --new-key`, restart TaskBridge, pair your other devices again. |
| Move to a new PC | Install TaskBridge there and copy the old `data` folder into it before the first start. |

## Logs

The hub writes `data/taskbridge.log`. Include it (remove anything private) when reporting a bug.
