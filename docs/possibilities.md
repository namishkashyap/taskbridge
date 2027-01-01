# What's possible: one task list on your PC and phone

You asked for:

1. An app that works **on its own** on the PC and on the phone.
2. It **syncs** PC ↔ phone over **Wi-Fi**, or over a **local network (LAN)** when there's no Wi-Fi.
3. When you **open your laptop**, it shows up by itself.
4. In the **morning (around 10–11 AM)** your phone shows **what's pending** and **what you started today**.
5. You can **add tasks by voice**.

All of this is possible. Below are the ways to do each part, what each choice costs you, and which one Task String uses (marked **✅ built**).

---

## 1. First, Wi-Fi vs LAN

Your home Wi-Fi **is** a local network (LAN). Two devices on the same Wi-Fi can talk to each other directly, **without internet**, just like cables on a LAN would. So "Wi-Fi or LAN" is really one feature: **sync over the local network**.

If there's no Wi-Fi router at all, you can still make a local network:

| Situation | How the PC and phone connect | Works with Task String? |
|---|---|---|
| Home / office Wi-Fi | Both join the same Wi-Fi | ✅ Yes |
| No Wi-Fi anywhere | Turn on the **phone's hotspot** and connect the laptop to it | ✅ Yes (no internet needed, no mobile data used for syncing) |
| USB cable | Phone **USB tethering** → the laptop gets a network through the phone | ✅ Yes |
| Ethernet cable at work | PC on cable, phone on Wi-Fi of the same router | ✅ Yes, if the network allows device-to-device traffic |
| Different places (phone at work, PC at home) | Needs a bridge over the internet: **Tailscale** (free, private) or a cloud server | Possible: Task String works through Tailscale (its addresses are allowed) |
| Bluetooth only | Bluetooth network sharing (PAN) | Possible in theory, slow and fiddly; not recommended |

---

## 2. Four ways to build it

### A. Offline-first web app + a small "hub" on your PC ✅ built (Task String)
- The PC runs a small program (the hub) that keeps the master copy of your tasks.
- The **same app** runs in the PC browser and on the phone. It's installed to the home screen like a normal app (a "PWA").
- Each device keeps **its own copy**, so it works with no connection. When they're on the same network, they sync within seconds.
- **Pros:** no cloud, no account, no subscription, no app store; one codebase for every device; your data stays at home.
- **Cons:** one-time phone setup (installing a certificate, about 2 min). No home-screen *widget* (web apps can't do widgets). The PC must be on for the phone to sync (the phone still works without it).

### B. Native apps (Android / iPhone / Windows)
Built with Flutter, React Native, or Kotlin + Swift.
- **Adds:** a real **home-screen widget** showing today's tasks, true **scheduled notifications at 10 AM** without internet, offline voice recognition on the phone, **automatic discovery** of the PC on the network (no IP addresses), background sync.
- **Cons:** several times more work. Android is easy to install from a file (APK). An **iPhone needs a Mac and a paid Apple developer account** ($99/year) to install your own app permanently.
- **Done in 1.1.0 for Android:** Task String's web app now ships inside a thin Android shell (plain Java, no Capacitor) that adds the widget, the 10 AM notification without internet, the phone's voice input, and pairing without a certificate. See [architecture.md](architecture.md#the-android-app).

### C. Cloud sync (Firebase, Supabase, or your own server)
- **Pros:** syncs **anywhere**, even when the PC is off; easy push notifications.
- **Cons:** needs internet on both devices, an account, and your tasks live on someone's server. Free tiers have limits.

### D. Use existing apps (no building)
- **Microsoft To Do, Google Tasks, Todoist, TickTick:** voice through Google Assistant or Siri, widgets, sync, a "My Day" view. Everything works through their cloud.
- **No-cloud combination:** **Syncthing** (syncs a folder between PC and phone over Wi-Fi/LAN) + a plain-text to-do app such as Markor (Android) or Obsidian.
- **Honest note:** if you only need *something that works today*, these already do most of it. Building your own is worth it when you want **privacy, LAN-only sync, no accounts**, or features exactly your way.

---

## 3. "Open by itself when I open my laptop"

| Way | Where | Status |
|---|---|---|
| Start the hub + open the app when you **sign in** | Windows Startup folder / macOS LaunchAgent / Linux autostart | ✅ built (installers) |
| Open when you **unlock the PC or open the lid** (wake) | Windows Task Scheduler (unlock + wake events) | ✅ built (Windows installer) |
| Only the **first time each day**, or every time, or never | Setting in the app | ✅ built |
| Open as its **own window** (not a browser tab) | Chrome/Edge app mode | ✅ built |
| Mac wake-from-sleep | `sleepwatcher` (a free tool) | Instructions in the Mac installer |

---

## 4. The morning view on your phone (~10 AM)

| Way | How it feels | Needs | Status |
|---|---|---|---|
| **Today screen** as the app's home page | Open the app → "Good morning · 3 due today, 1 in progress, 1 overdue… Next up: …" plus lists | Nothing | ✅ built |
| **"Read my day" button** | The phone reads your day out loud | Nothing | ✅ built |
| **Notification at 10:00 from the Android app** | "Good morning · your tasks for today" with the list; tapping it opens the app | The Task String Android app | ✅ built (1.1.0) |
| **Push notification at 10:00 via ntfy** | Same, for iPhone or while away from home | Free **ntfy** app on the phone, internet on the PC (or run your own ntfy server at home) | ✅ built (optional) |
| **Reminder when a task's time comes** | "Call bank – 11:00" notification, with **Done** and **In 10 minutes** | The Android app (1.5.0), or ntfy as above | ✅ built |
| **Phone automation opens the app at 10:00** | iPhone: Shortcuts → Automation → Time of Day → Open App. Android: Modes & Routines (Samsung), MacroDroid, or Tasker | Nothing extra | Works today (set up on the phone) |
| **Home-screen widget** | Always visible, no tap | The Task String Android app | ✅ built for Android (1.1.0); iPhone would need a native app |

"Started today" is tracked: pressing **Start** on a task records when you started it, and the Today screen shows an **In progress · since 9:40** section.

---

## 5. Adding tasks by voice

| Way | Works offline? | Status |
|---|---|---|
| **Mic button in the app.** Say "Call the bank tomorrow at 11 a.m., urgent" and it fills in the date, time and priority | Needs internet in Chrome (Google speech). Safari uses Apple's speech service. The Android app uses the phone's speech recognizer, which can work offline | ✅ built |
| **Microphone key on the phone keyboard** (Gboard / iPhone keyboard) in the task box | Often yes (offline voice typing) | ✅ works automatically |
| Many languages for speech (English-India, Hindi, Punjabi, …) | n/a | ✅ setting (dates and times are understood in English) |
| "Hey Siri / Hey Google, add a task" | n/a | Future: needs a small "add" API + a Shortcut (iPhone) or a native app (Android) |
| 100% private offline speech: phone records → **Whisper** on your PC transcribes over Wi-Fi | Yes | Future idea |

What the voice and typing parser understands: *today, tonight, tomorrow (morning/evening), day after tomorrow, Monday… / next Friday, this weekend, next week, in 3 days, in two weeks, 15th December, Dec 15, 20/12, 2027-01-05, at 3, at 3:30 pm, 9am, noon, by 5 p.m., in the morning, urgent / ASAP / important / !!, "starting now"*. Filler like "remind me to…" and "add a task to…" is removed.

---

## 6. How the sync works (and why it's safe from conflicts)

- Every task carries a "last changed" time. When two devices change the **same** task while apart, the **later change wins**, everywhere. Different tasks never clash.
- Each device only sends what changed since its last sync, so syncing is quick even with thousands of tasks.
- Deleting keeps a small "deleted" marker so a task doesn't come back from another device.
- The hub keeps a **daily backup** (last 14 days) in `backups/` in its data folder.

---

## 7. Limits (honest list)

- The phone syncs only when it's on the **same network as the PC** and the hub is running (it works offline in between and catches up automatically).
- On **iPhone**, the first phone setup needs **installing a certificate**, or using "basic mode" (no offline start, no in-app mic button). The Android app doesn't need it.
- If your PC's address changes (new router, hotspot), the phone may need the new address. A **DHCP reservation** in your router fixes the address permanently. The app also has a "PC address" setting.
- No home-screen widget on iPhone (needs a native app and an Apple developer account).
- The APK and the Windows installer are not code-signed by a known publisher, so Android and Windows show a warning before installing.
- Tested automatically on Linux (browsers, the Android app's page with a stand-in bridge, JVM tests of the app's logic) and with the Windows installer and Windows Python under Wine. The **APK on a real phone, the installer on a real Windows PC, and the Mac installer were not tested** in this environment.

## 8. Suggested roadmap

1. Try Task String for a week on your PC and phone.
2. Add **recurring tasks** ("every Monday").
3. Add a simple **"add task" API** so Siri Shortcuts / Google Assistant routines can add tasks by voice from the lock screen.
4. ~~Wrap the app for **Android** to get a widget and offline notifications.~~ Done in 1.1.0.
5. Optional: **Tailscale** for syncing when you're away from home, still without a cloud.
