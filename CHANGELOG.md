# Changelog

All notable changes to TaskBridge are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## 1.10.0 - 2027-01-02

Your day is one string, and Task String knows how much of it is free. Update the PC first: an older one drops how long a task takes.

### Added
- **A new design, One string.** Today is one line from morning to evening. Tasks sit on it at their time, the one in progress moves, a finished one becomes a knot, and the free time in between says how long it is. Tap a free part and the next task goes there. In the calendar each week has its string: a taller wave is a busier day. It is the normal design now; the five earlier ones are still under *Design and colours*.
- **How long a task takes.** Say or type it (*"Edit the photos for 2 hours"*), or choose *Takes* when you edit a task.
- **Find a time.** For a task without one: up to three free places in the next two weeks where it fits, with what comes before or after.
- **One task on its own screen**, with the time that is left, *Mark as done* and *Pause*.
- **Your day as a string in the Windows and Mac apps**, above Today, with the free times as buttons, and *Find a time* in the edit window.
- **Hours of your day** in Settings, on each device: free time is counted between them (9:00 to 18:00 until you change it).

### Fixed
- The Mac app closed at once when it was opened straight from the disk image, before it was in Applications.

## 1.9.0 - 2027-01-02

Task String updates itself, listens with its own voice AI, and has a new logo and new settings. Install this version once by hand; later ones come by themselves.

### Added
- **Updates by themselves** on Android, Windows and Mac, from the releases on GitHub. *Stable* gets finished versions, *Beta* gets new things first. Settings → **Updates** has the choice, a button to look now, and a switch. Opening an app looks too, and a new version is offered right there. The computer updates while nobody uses it and the window is closed, the phone on Wi-Fi while the app is not open. Each file is checked against its SHA-256 before it is used, and nothing about you or your tasks is sent. Android asks once whether Task String may install apps.
- **Spoken commands**, understood without internet: *What do I have today?*, *Mark call the bank as done*, *Start the invoice*, *Show the calendar*.
- `main` makes stable versions and `dev` makes betas. GitHub tests every push; one command on the PC builds and releases it (`scripts/build/release.py`).

### Changed
- **A new logo:** one string that ties itself into a tick, on every device, in the same red as before. Everything you see now says Task String.
- **Settings** is a short list now, with a page for each part: an icon, a few words and the switch beside them. A task, your devices and the voice sheet look the same way.
- **The voice AI inside the Android app is the normal choice.** With *Automatic*, a phone in a language the AI does not know listens in English and no longer goes to Google's voice typing. Hindi, Punjabi and others still use the phone's voice typing when you choose them. The sheet says which one is listening.
- An update no longer brings back a desktop shortcut, or opening at sign-in or unlock, that you had removed.

### Fixed
- The Windows app wears a light or dark theme you chose from the start, not only after you change it again.

## 1.8.0 - 2027-01-01

Every device has its own number, and its tasks their own part. Update the PC first; older apps keep working with it.

### Added
- **A number of 4 digits for each device**, next to its name in Devices. No two are the same, so two phones of one kind can be told apart. It stays when the device gets another name. It is only a name: connecting a phone still needs Connect on both, or the pairing code.
- **All tasks by device**: a part for each device with the open tasks that were added on it. *By date* and *By device* change between the two. It shows once there are two devices.
- The PC now keeps who added a task. Later changes by another device do not move it, and a repeating task stays with the device that began it.

### Changed
- The shortcuts that the Windows installer makes are called Task String; it takes the ones called TaskBridge away.

### Good to know
- Tasks from before this version are under *Other tasks*, because only the device that changed them last was written down.

## 1.7.0 - 2027-01-01

Task String is a real Windows app now, and there is one for the Mac. The phone stays as it is.

### Added
- **Windows app** (WinUI 3, Fluent): Today, Calendar, All tasks, Done, search, devices and settings, in light and dark, with your Windows colour, String red or the colour of String Wall. It works by keyboard and with a screen reader, and keeps working while the sync part is off. Settings → **Open Task String as** brings the page back; the designs and 74 themes are still there.
- **Mac app** for Apple silicon and Intel, with its own sync part, so that a Mac needs no Python. It waits in the menu bar. Not tried on a real Mac yet.
- `tests/hubs.py` checks that the Mac's sync part answers exactly as the PC's.

### Changed
- The Windows installer is larger (about 90 MB), because the app brings all it needs.

## 1.6.0 - 2027-01-01

A new logo and a new app to go with it: five designs, the themes of String Wall, a calendar, and devices that hear from each other at once. Update the PC first; an app of 1.6.0 works with an older PC, without the new connection features.

### Added
- **Logo and brand guideline.** A string that turns into a tick, in `brand/`, with the guideline as a PDF. All icons are drawn by `scripts/build/build_brand.py`.
- **Five designs**: String, Boxes, Day, List, and Earlier, which is the app as it was.
- **72 themes, the same as on String Wall**, a light and a dark one that follow the phone, or your own colours. Letters, size, corners, ticks, cards and threads can be changed one by one. Every theme is tested for text that can be read.
- **The phone wears what the wall wears**, and can send a theme to the wall (String Wall 0.7.0).
- **Calendar** with the tasks of each day and the days a repeating task comes again. Tap a day, or an hour in Day, and the next task goes there.
- **Send a text or link** from one device to another. The PC shows a Windows notification; the Android app shows one too, within about 15 minutes when it is closed.
- **Your devices**, behind the sync status: who is connected and when the others were last here.
- **Move all to today** for overdue tasks, and Today, Tomorrow, In a week and No date in the edit window.

### Changed
- Changes reach the other devices at once while the app is open, in place of every few seconds.
- The widget, the status bar and the splash screen follow the chosen theme or the new colours.
- An app that is open while the PC is updated finds the new connection features within about a minute.

## 1.5.0 - 2027-01-01

Reminders, repeating tasks and sharing. Update the PC first: an older PC part drops the repeat.

### Added
- **Reminders on the phone (Android app).** A task with a time rings at that time, without the PC, ntfy or internet. **Done** finishes it and **In 10 minutes** brings the reminder back, both without opening the app. Settings turns them off for this phone.
- **Repeating tasks.** "Gym every Monday at 7am", "pay rent on the 5th of every month", or *Repeats* in the edit window. Finishing one brings the next by itself, on the phone, on the PC and on String Wall. Finished on two devices, it still brings only one.
- **Share into Task String (Android app).** Share a message, link or page from another app. You see the task first; a day and time in the message are picked up, and the whole text or link goes into the notes.
- Links in the notes can be opened from the edit window.

### Changed
- A task has one more field, `repeat` (see [architecture](docs/architecture.md)).

## 1.4.0 - 2026-12-31

Voice notes that stay on the phone (Android app). The PC does not need this version.

### Added
- **Voice notes without internet.** The app writes down what you say by itself, with [TinyASR](https://github.com/dkaraush/tinyasr), and shows the words while you speak. It understands English, Spanish, Italian and Portuguese; other languages still use the phone's own voice typing. The sound never leaves the phone and is not kept.
- **Check before it's added.** You see the text, the day and the time, and can correct it, speak again or close it.
- **Longer notes.** The first sentence becomes the task and the rest its notes. A day or time said later in the note counts too.
- **Say a task from the home screen**: the microphone on the widget, or hold the app's icon and choose **Say a task**.
- The app now asks for the **microphone**, the first time you use it.

### Changed
- The Android app is now called **Task String**, like on the PC. It updates the app TaskBridge and keeps its tasks and connection.
- The app grew from 0.7 MB to 35 MB, nearly all of it the voice model.
- `build_android.py` also works with an Android SDK on Windows (`ANDROID_SDK_ROOT`, d8), and downloads the voice model once, checked by its SHA-256.

## 1.3.0 - 2026-12-31

### Changed
- **New name on the PC: Task String.** It is now the phone side of String Wall: tasks written on the wall are here, and the other way round. The Android app keeps the name TaskBridge until its next build, and everything a paired phone relies on (addresses, headers, certificates, data folder) is unchanged, so nothing has to be connected again.

### Added
- **The colours of the wall.** Opened from String Wall, the page takes over the wall's theme.

## 1.2.0 - 2026-12-28

The phone and the PC find each other by themselves.

### Added
- **Automatic connection (Android app and PC).** On the same Wi-Fi, the app shows your PC and the PC shows your phone, with a Windows notification ("... is available"). Press **Connect** on both, in any order. No QR code, address or pairing code. Both screens show the same 4-digit number, so you know it's your own device.
- **Reconnects by itself** when the PC gets a new address: the app looks for the PC it knows and continues.
- **Background sync** on the phone about every 15 minutes while it's on Wi-Fi (also Wi-Fi without internet), so the widget and the morning brief are up to date without opening the app. Before you connect, the same check tells you once a day when a PC with TaskBridge is available.
- **TaskBridge icon in the Windows notification area**: open or quit TaskBridge.
- The PC shows which phones are connected, and offers a **button to fix the Windows firewall** when it keeps the phone out.
- Config setting `discoveryPort` (UDP 8767).

### Fixed
- **The Windows installer never added its firewall rule.** The command was quoted wrongly, so Windows rejected it, and the installer didn't notice. Phones could then only connect if Windows happened to let Python through. This affected 1.1.0 and 1.1.1.
- The rule was also meant for networks marked *Private* only, while Windows marks most Wi-Fi networks *Public*. It now covers private networks, and on public ones only devices in the same local network.

- **Android app closed right after a change:** Android saves the page's storage a little late, so the app could forget its connection or the newest task. The app now keeps its own copy and restores from it.

### Changed
- Changes made on the phone show up on the PC's page within about 3 seconds, and the other way round within about 8 (before: up to 30).
- Connecting by QR code or by typing the code still works, under **Connect by hand instead**.

## 1.1.1 - 2026-12-22

Fixes from testing the Android app on a real Android system (Android 9 in an emulator, paired with a real hub).

### Fixed
- **Morning brief on time:** the Android app now uses an exact alarm (permission `USE_EXACT_ALARM` on Android 13+, `SCHEDULE_EXACT_ALARM` on Android 12). Before, Android treated it as an inexact alarm that could arrive up to an hour late (longer on older Android).
- **Changing the brief time** on the PC or in the app now reaches the phone's notification schedule right away (when saved in the app, or the next time the app is opened). Before, it could take up to an hour.
- **Read my day** on a phone without a text-to-speech voice: every tap now says how to fix it ("Install Speech Services by Google"); before, only the first tap did and later taps did nothing. If the chosen voice language isn't installed, the phone's default voice is used instead of staying silent.
- **Counts on the Today card** now match the lists, the PC's brief and the notification: a task in progress counts as "in progress" only, not also as "due today". Before, the Today tile could say 2 while the Today list showed 1.
- **Sync retries sooner after a failure** (after 3 s, then 10 s), so the app shows "Synced" within seconds when Wi-Fi is still reconnecting after unlocking, instead of "Offline" for up to 30 s.
- **Older Android WebViews** (before Chrome 111): the task tick-boxes were invisible and the top bar had no background, so the list showed through it. The see-through colours are now plain theme colours instead of `color-mix()`. Pop-up messages can't run off the screen, and the mic's listening ring is drawn correctly.
- The setup page's **"Open in the app"** button showed link-blue text.

## 1.1.0 - 2026-12-22

### Added
- **Windows installer** (`TaskBridge-Setup-<version>.exe`, NSIS): installs per user without administrator rights into `%LOCALAPPDATA%\Programs\TaskBridge`, with its own Python and a `TaskBridge.exe` launcher (no console window). Options: start at sign-in, show tasks on unlock/wake, desktop shortcut, and a Windows Firewall rule for private networks. Start-menu entry and an entry in Settings → Apps with an uninstaller (asks whether to keep your tasks). Updating stops the running TaskBridge first and keeps your tasks. Silent install and uninstall with `/S`.
- **Android app** (`TaskBridge-<version>.apk`, Android 6+): the same app in a native shell, with pairing from the PC's QR code (no certificate to install: it pins your PC's certificate authority by fingerprint), a **home-screen widget** with today's tasks, the **morning brief as a notification** at the brief time set on the PC (refreshed from the PC first when on your Wi-Fi), the phone's own voice input and text-to-speech, and sharing for exports. Built without Gradle (`scripts/build/build_android.py`).
- The PC's phone setup page offers the Android app (**Download the app**, then **Open in the app**), served by the hub at `/TaskBridge.apk`.
- `--stop` command-line option (exit code 3 when a different copy of TaskBridge holds the port).
- Installed copies keep their data in the per-user folder (`%APPDATA%\TaskBridge` on Windows).
- Tests: Android logic tests on the JVM (40 checks), an end-to-end test of the Android app's page with a stand-in bridge, and more hub tests (18 in total). CI builds the APK, the installer and the zips.
- `--restore FILE` command: restores the task list from a daily backup, keeps the replaced file as `backups/pre-restore-<time>.json`, and gives the data a new sync epoch so devices merge back anything newer.
- `--version` command-line option.
- `Uninstall TaskBridge.bat` for Windows.
- End-to-end test (`tests/e2e/sync.e2e.js`): a real hub with a PC browser and an emulated Android phone.
- Release build script (`scripts/build/build_release.py`) that makes the cross-platform zip and the Windows zip with a pinned, checksum-verified Python.
- Documentation in `docs/`: getting started, user guide, configuration, architecture, sync protocol and API, security, troubleshooting, development.
- Project files: MIT license, contributing guide, security policy, third-party notices, CI workflow, issue and pull-request templates, `.editorconfig`, `.gitattributes`.

### Fixed
- The hub now reads the whole request body before answering. Before, a refused request (for example a wrong pairing code) could reach the client as "connection reset" instead of "wrong code", which made a phone show *Offline* instead of *Pair again*.
- Request bodies sent in chunks (no `Content-Length`) were read as empty, so such a sync looked successful while nothing was sent.

### Changed
- The phone setup page and the PC's "Connect your phone" steps lead with the Android app; the certificate steps remain for iPhone and for Android without the app.
- The zips include the Android app when it has been built.
- Project layout: the hub moved to `hub/server.py`; installers moved to `scripts/windows`, `scripts/macos` and `scripts/linux`; `POSSIBILITIES.md` moved to `docs/possibilities.md`. The `.bat` launchers and installers were updated to the new paths; the `data/` folder stays at the project root, so existing installs keep their tasks. After updating an existing install, run `Install on Windows.bat` (or the macOS/Linux installer) again so the auto-start entries point to the new location.
- The bundled Windows Python is no longer stored in the repository; it is added by the release build.

## 1.0.0 - 2026-12-13

First version.

### Added
- **Hub** (`server.py`, Python 3.8+ standard library only): keeps the master copy of tasks in `data/tasks.json` with daily backups (14 kept), serves the app on `http://localhost:8765` and to phones on `https://<pc-ip>:8766`.
- **Offline-first app** for PC and phone (installable web app): Today view (In progress, Overdue, Today, Pending, Next 7 days, Done today), All tasks and Done tabs, task editing with notes, date, time, priority and status, Undo for every change, light and dark themes.
- **Sync** over Wi-Fi, hotspot, USB tethering or LAN: per-task last-writer-wins with device tie-break, incremental pulls by server sequence number, delete tombstones, clock-offset correction, epoch reset handling; syncs after each change, every 30 s, on focus and on reconnect.
- **Natural-language input** ("Call bank tomorrow at 11am urgent") with live preview chips.
- **Voice input** with the browser's speech recognition, language setting, and "Read my day" speech output.
- **Pairing** with a 12-character code; QR code on the PC; automatic pairing for the PC's own browser; rate limiting of wrong codes.
- **HTTPS for phones** with a pure-Python certificate authority restricted to private-network names and addresses; certificates renew when the PC's address changes.
- **Phone setup page** with certificate download, trust check, pairing link and add-to-home-screen help; basic mode without a certificate.
- **Opens by itself** on Windows sign-in, unlock and wake (Startup shortcut + Task Scheduler), macOS login (LaunchAgent) and Linux login (XDG autostart); once a day, every time or never; Chrome/Edge app window.
- **Morning brief** (default 10:00) and **timed-task reminders** pushed through ntfy (optional).
- **Windows download with bundled Python**, so nothing else needs installing.
- Tests: 40 parser cases, 11 hub tests.
