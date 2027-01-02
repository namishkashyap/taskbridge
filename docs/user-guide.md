# User guide

Task String is the same app on your PC and your phone. Everything below works on both. The Android app adds a few phone-only extras, described in [The Android app](#the-android-app).

- [The Today screen](#the-today-screen)
- [Adding tasks](#adding-tasks)
- [Adding tasks by voice](#adding-tasks-by-voice)
- [What you can say or type](#what-you-can-say-or-type)
- [Working with tasks](#working-with-tasks)
- [Your devices](#your-devices)
- [Morning brief and reminders](#morning-brief-and-reminders)
- [Opening by itself on the PC](#opening-by-itself-on-the-pc)
- [The Android app](#the-android-app)
- [Settings reference](#settings-reference)
- [Backups and export](#backups-and-export)

## The Today screen

The app opens on **Today**. The top shows the date and what comes next, with how much is due today, in progress and overdue.

Below it, your open tasks are grouped:

| Group | Shows |
|---|---|
| **In progress** | Tasks you pressed **Start** on, with the time you started ("since 9:40") |
| **Overdue** | Not done, due before today |
| **Today** | Due today, sorted by time |
| **No date** | Open tasks without a date |
| **Next 7 days** | Due in the coming week |
| **Done today** | What you finished today |

The other tabs at the bottom:

- **Calendar**: the month. Each week has its string, and a taller wave is a busier day (the other designs show a dot for each task, and an open dot where a repeating task comes again). Tap a day to see it; the next task you write goes there.
- **All**: everything open, grouped by day, plus *No date*.
- **Done**: completed tasks, newest first.

The loudspeaker reads the summary out loud (uses your phone's or PC's built-in voice).

## Your day on one string

In the design **One string**, Today is one line from morning to evening. Tasks hang on it at their time. The one in progress moves and says how long is left, and a finished one becomes a knot.

- **Free time.** The line says how long each free part is, and the title how much is left today. Tap a free part and the next task you write goes there.
- **No time yet.** Tasks without a time stand below. **Find a time** asks how long it takes and offers up to three free places in the next two weeks. A repeating task stays on its day.
- **One task.** Tap a task to see it alone, with the time that is left, **Mark as done** and **Pause**. *Edit* is at the top.
- **Hours of your day.** Free time is counted between 9:00 and 18:00. Change that in Settings → **Hours of your day**, for each device. A task with no length counts as 30 minutes.

The Windows and Mac apps show the same line above Today. Press a free time there and the next task goes to it. *Takes* and *Find a time* are in the edit window.

## Designs and themes

The half-filled circle at the top opens **Design and colours**.

- **Design**: *String* (cards on a thread), *Boxes* (like the wall), *Day* (hour by hour; tap a free hour to add a task there), *List* (only the words) and *Earlier* (the app as it was before 1.6).
- **Theme**: *Like my wall* takes over what String Wall wears and changes with it. *Light and dark* follows the phone. *One theme* stays. *My colours* makes one from two hues. **Put … on my wall too** sends the theme to String Wall.
- **Details**: letters, size of the words, corners, the mark to tick off, cards, and what things hang on.

## Adding tasks

Type in the box at the bottom and press **Enter** (or the arrow).
While you type, chips under the box show what Task String understood, for example *Tomorrow · 11:00 AM* and *High priority*. The words it used for that are removed from the title.

Every add, finish and delete shows a toast with **Undo**.

## Adding tasks by voice

Tap the **mic** button and speak. In a browser the task is added when you stop talking; the Android app shows it to you first.

| Option | Notes |
|---|---|
| In-app mic | Uses the browser's speech recognition. In Chrome this needs internet (Google's speech service). Safari uses Apple's. Needs the secure `https://` address on the phone. |
| Android app | Understands English, Spanish, Italian and Portuguese by itself, without internet. Pause for a moment (or press **Done**), check the text, day and time, then press **Add task**. In a longer note the first sentence becomes the task and the rest its notes. For other languages the mic opens the phone's own voice typing. |
| Keyboard mic | The microphone key on Gboard or the iPhone keyboard works in the task box, often offline. Also works in basic mode. |
| Language | Settings → **Voice** → *I speak*: Automatic, English (US/UK/India), Spanish, Italian, Portuguese, Hindi, Punjabi, Urdu, Bengali, Tamil, Telugu and more. Dates and times are understood in English. |

In the Android app you can also say what to do at once: *What do I have today?* or *tomorrow?* (it reads aloud), *Mark call the bank as done*, *Start call the bank*, *Show the calendar*, *Open settings*. A change can be undone in the message that follows. Nothing is deleted by voice.

## What you can say or type

| You say | Title | When | Other |
|---|---|---|---|
| Call bank tomorrow at 11am | Call bank | tomorrow 11:00 | |
| Remind me to pay rent on Monday | Pay rent | next Monday | "remind me to" is dropped |
| Finish the report by 5 p.m. urgent | Finish the report | today 17:00 | high priority |
| Meeting with Ravi next Monday at 3 | Meeting with Ravi | Monday 15:00 | "at 3" means 3 PM |
| Gym in the morning | Gym | today 09:00 | |
| Write blog post starting now | Write blog post | today | starts **In progress** |
| Renew passport in two weeks | Renew passport | in 14 days | |
| Submit tax form on 15th December | Submit tax form | 15 Dec | |
| Gym every Monday at 7am | Gym | next Monday 07:00 | repeats every Monday |
| Pay rent on the 5th of every month | Pay rent | the next 5th | repeats every month |
| Edit the photos for 2 hours | Edit the photos | no date | takes 2 hours |
| Buy groceries | Buy groceries | no date | goes to *Pending* |

Understood words:

- **Days:** today, tonight, tomorrow, day after tomorrow, Monday…Sunday, next Friday, this weekend, next week, in 3 days, in two weeks.
- **Dates:** 15th December, Dec 15, 15/12 (day first), 2027-01-05. A date that has passed this year means next year.
- **Times:** at 3, at 3:30 pm, 9am, 11 a.m., noon, midnight, by 5 p.m., in the morning (09:00) / afternoon (14:00) / evening (18:00), tonight (20:00). A bare 1–6 means PM.
- **How long:** for 2 hours, for 30 minutes, for half an hour, for an hour and a half, at the end or before the day or time.
- **Repeats:** every day, daily, every weekday, every Monday, every Tue and Sat, every 2 weeks, every month, on the 31st of every month, every year.
- **Priority:** urgent, ASAP, important, high priority, top priority, `!!`.
- **Status:** "starting now", "start now", "right now" → In progress, due today.
- **Ignored filler at the start:** "remind me to", "add a task to", "new task", "I need to", "I have to", "please".

## Working with tasks

| To… | Do this |
|---|---|
| Start working on a task | Tap **Start**. It moves to *In progress* and records the start time. **Pause** moves it back. |
| Finish | Tap the circle on the left. Tap again to reopen. |
| Edit title, notes, date, time, length, repeats, priority, status | Tap the task (in *One string*, then **Edit**) |
| Open a link from the notes | Tap the task → **Open …** under the notes |
| Delete | Tap the task → **Delete** (with Undo) |

### Repeating tasks

Choose *Repeats* when you edit a task, or say it ("every Monday"). When you finish the task, the next one appears by itself on its next day; days you missed are skipped. Reopen the finished one and the next goes away again. A task on the 31st comes on the last day of shorter months. To stop the series, delete the open task or set *Repeats* to **Never**.

## Your devices

The sync status at the top opens **Your devices**: who is connected, and **Sync now**. Each device has its own **ID of 4 digits** there, so that two phones with the same name can be told apart. The ID stays the same; it is not a password and nobody can connect with it. (The number you compare when you connect a phone is another one, and new each time.)

With two or more devices, **All** has two orders: **By date** and **By device**. By device gives each device its own part with the open tasks that were added on it. All devices still see all tasks. Tasks from before version 1.8 are under **Other tasks**.

 Under **Send a text or link** you can send something to your PC or to another phone. It is shown at the top of the app there, with *Open link*, *Copy* and *Make a task*. The PC also shows a Windows notification. The Android app shows a notification when it is closed, within about 15 minutes. What nobody picks up is deleted after 7 days.

In the Android app you can also share something from another app to Task String and press **Send to my PC**.

| Pill | Meaning |
|---|---|
| **Synced** / **Synced 3 min ago** | Up to date with your PC |
| **2 to sync** | Changes waiting to be sent (normally gone in a second) |
| **Offline · 2 saved here** | Can't reach your PC. Your changes are safe on this device and are sent automatically later. |
| **Pair again** | The pairing code isn't accepted. Enter the code shown on the PC (Settings → Connect a phone). |
| **This device only** | Not paired. The app works fully, just without sync. |

While the app is open, changes arrive at once. It also syncs right after every change and whenever you open or switch back to the app.

## Morning brief and reminders

Settings → **Morning brief & reminders** (these settings are stored on the PC, so they're shared by all devices).

With the **Android app**, the brief shows as a notification on the phone at the brief time, with no extra setup and no internet (see [The Android app](#the-android-app)). The ntfy option below is for iPhone, or for getting the brief while away from home.

| Setting | Default | What it does |
|---|---|---|
| Brief time | 10:00 | When the morning brief is sent |
| Morning brief on | on | Send the brief once a day at the brief time. If the PC was asleep then, it is sent when the PC wakes, up to 3 hours late; after that it is skipped for the day. |
| Also open Task String on the PC at brief time | off | Opens the dashboard on the PC at brief time too |
| Phone notifications (ntfy address) | empty | Where to push the brief and reminders |
| Remind me when a task's time comes | on | A notification at the time of each timed task due today (sent up to 30 minutes late if the PC was asleep). Needs ntfy; the Android app has its own reminders, so you don't need both. |

The brief looks like this:

```
2 due today, 1 in progress, 1 overdue, 3 pending
▶ Write report
⚠ Send invoice (was due 12-14)
• Call bank at 11:00
```

**Getting notifications on the phone (optional):**

1. Install the free **ntfy** app (Android or iPhone).
2. Subscribe to a long, hard-to-guess topic name, for example `taskbridge-k3j9x2q7`.
3. In Task String settings, enter `https://ntfy.sh/taskbridge-k3j9x2q7` and tap **Send a test brief**.

Tapping a notification opens Task String. This uses the internet (ntfy.sh); topic names are public, so make yours hard to guess, or run your own ntfy server at home.

**No-setup alternative:** let the phone open Task String at 10:00 by itself. iPhone: Shortcuts → Automation → Time of Day → Open App. Android: Modes & Routines (Samsung), MacroDroid or Tasker.

## Opening by itself on the PC

Setting **When I sign in / unlock my PC**:

| Choice | Behaviour |
|---|---|
| First time each day (default) | Opens once a day, the first time you sign in, unlock or wake the PC |
| Every time | Opens on every sign-in, unlock and wake |
| Never | The hub still runs and syncs; open Task String from the desktop shortcut |

On Chrome or Edge, Task String opens in its own app window. Otherwise it opens in your default browser.

## The Android app

The Android app is the same Task String app, packed with your PC's files so it opens instantly and works offline. It adds:

| Feature | How it works |
|---|---|
| **Finds your PC** | On the same Wi-Fi the app and the PC show each other. Press **Connect** on both; the same 4-digit number on both screens shows it's the right device. If the PC's address changes later, the app finds it again. |
| **Background sync** | About every 15 minutes on Wi-Fi (Android decides the exact moment), so the widget and the morning brief are current. |
| **Pairing by QR code** | Scan the QR code on the PC, then tap **Open in the app** on the setup page. The app checks your PC's certificate against the one in the QR code and only ever trusts that one, so you don't install any certificate. Without the QR code: enter the PC's address and the pairing code on the start screen. |
| **Morning brief notification** | At the brief time set on the PC (default 10:00), on the minute, the phone shows *"Good morning · your tasks for today"* with what's due, in progress and overdue. If the phone is on your Wi-Fi it first gets the latest tasks from the PC; otherwise it uses what it last synced. If the phone was off at the brief time it shows the brief when it's turned on, up to 3 hours late. Switch it off for this phone in Settings → This device → **Morning brief as a notification on this phone**. Turning off the brief on the PC turns it off everywhere. |
| **Reminders** | A task with a time shows a notification at that time, also without the PC or internet. **Done** finishes it; **In 10 minutes** reminds you again. If the phone was off, it is shown when it is turned on, up to 6 hours late. Switch it off in Settings → This device. |
| **Share into the app** | In WhatsApp, Gmail, Chrome or any other app: **Share** → **Task String**. Check the task, then press **Add task**. "Can we meet tomorrow at 5pm?" becomes a task for tomorrow at 5 PM with the message in its notes; a page becomes a task with its link. |
| **Home-screen widget** | Long-press the home screen → Widgets → **Task String · Today**. Shows today's summary and tasks (in progress, overdue, due today); tap it to open the app, tap **+** to add a task. It updates whenever the app syncs, every 30 minutes and just after midnight. |
| **Voice** | See [Adding tasks by voice](#adding-tasks-by-voice). The microphone on the widget, or **Say a task** when you hold the app's icon, starts listening at once. **Read my day** uses the phone's text-to-speech voice; if the phone has none, Task String says so (install **Speech Services by Google** from the Play Store). |
| **Back button** | Closes an open dialog first; otherwise leaves the app. |
| **Export** | Settings → This device → **Save a copy of all tasks** opens the share sheet (save to Files, Drive, email…). |

The app talks only to your PC, and only on your home network (addresses like `192.168.x.x`, `10.x.x.x`, `172.16–31.x.x`, Tailscale's `100.64–127.x.x`, or `*.local`). The one exception is looking for a new version of itself (Settings → Updates), which can be turned off.

Android 13 and newer ask whether Task String may show notifications; allow it for the morning brief and reminders. Some phones (Xiaomi, Huawei, some Samsung modes) stop alarms of apps they consider unused. If the brief doesn't show up, set Task String's battery usage to **Unrestricted**.

## Settings reference

| Section | Settings |
|---|---|
| **Connect a phone** (PC only) | How to connect; QR code, pairing code and which PC address to use |
| **Sync** | Status, **Sync now**, pairing code, PC address (leave empty for automatic), **Download everything again** |
| **Morning brief and reminders** | See above; in the Android app also what this phone shows |
| **Voice** | Who listens, your language, a try, and what you can say |
| **Design and colours** | Designs, themes and details |
| **This device** | Name, ID, **Save a copy of all tasks** |
| **Updates** (the apps) | This version, **Look now**, Stable or Beta, update by itself |

## Backups and export

- The hub keeps a **daily backup** of all tasks in `backups/` in the data folder (the last 14 days). The data folder is `%APPDATA%\TaskBridge` for the Windows installer, otherwise `data/` in the Task String folder (see [configuration.md](configuration.md#the-data-folder)).
- To recover from a backup, stop Task String and run `python hub/server.py --restore <data folder>/backups/tasks-<date>.json`, then start it again. Your devices merge back anything newer they still have. With the Windows installer: `"%LOCALAPPDATA%\Programs\TaskBridge\python\python.exe" "%LOCALAPPDATA%\Programs\TaskBridge\hub\server.py" --restore "%APPDATA%\TaskBridge\backups\tasks-<date>.json"`.
- **Export tasks (JSON)** in Settings downloads your tasks from the device you're on.
- To move to a new PC, copy the whole data folder to the new installation before its first start. Devices stay paired.
