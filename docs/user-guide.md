# User guide

TaskBridge is the same app on your PC and your phone. Everything below works on both.

- [The Today screen](#the-today-screen)
- [Adding tasks](#adding-tasks)
- [Adding tasks by voice](#adding-tasks-by-voice)
- [What you can say or type](#what-you-can-say-or-type)
- [Working with tasks](#working-with-tasks)
- [The sync pill](#the-sync-pill)
- [Morning brief and reminders](#morning-brief-and-reminders)
- [Opening by itself on the PC](#opening-by-itself-on-the-pc)
- [Settings reference](#settings-reference)
- [Backups and export](#backups-and-export)

## The Today screen

The app opens on **Today**. The top shows a greeting, the date, a one-line summary ("2 tasks due today, 1 in progress, 1 overdue…") and four counters: **Today**, **Doing**, **Overdue** and **No date**.

Below it, your open tasks are grouped:

| Group | Shows |
|---|---|
| **In progress** | Tasks you pressed **Start** on, with the time you started ("since 9:40") |
| **Overdue** | Not done, due before today |
| **Today** | Due today, sorted by time |
| **Pending · no date** | Open tasks without a date |
| **Next 7 days** | Due in the coming week |
| **Done today** | What you finished today |

Other tabs:

- **All tasks**: everything open, grouped by day, plus *No date*.
- **Done**: completed tasks, newest first.

**Read my day** reads the summary out loud (uses your phone's or PC's built-in voice).

## Adding tasks

Type in the box at the bottom and press **Enter** (or the **+** button).
While you type, chips under the box show what TaskBridge understood, for example *Tomorrow · 11:00 AM* and *High priority*. The words it used for that are removed from the title.

Every add, finish and delete shows a toast with **Undo**.

## Adding tasks by voice

Tap the **mic** button and speak. The task is added when you stop talking.

| Option | Notes |
|---|---|
| In-app mic | Uses the browser's speech recognition. In Chrome this needs internet (Google's speech service). Safari uses Apple's. Needs the secure `https://` address on the phone. |
| Keyboard mic | The microphone key on Gboard or the iPhone keyboard works in the task box, often offline. Also works in basic mode. |
| Language | Settings → **Voice language**: English (US/UK/India), Hindi, Punjabi, Urdu, Bengali, Tamil, Telugu and more. Dates and times are understood in English. |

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
| Buy groceries | Buy groceries | no date | goes to *Pending* |

Understood words:

- **Days:** today, tonight, tomorrow, day after tomorrow, Monday…Sunday, next Friday, this weekend, next week, in 3 days, in two weeks.
- **Dates:** 15th December, Dec 15, 15/12 (day first), 2027-01-05. A date that has passed this year means next year.
- **Times:** at 3, at 3:30 pm, 9am, 11 a.m., noon, midnight, by 5 p.m., in the morning (09:00) / afternoon (14:00) / evening (18:00), tonight (20:00). A bare 1–6 means PM.
- **Priority:** urgent, ASAP, important, high priority, top priority, `!!`.
- **Status:** "starting now", "start now", "right now" → In progress, due today.
- **Ignored filler at the start:** "remind me to", "add a task to", "new task", "I need to", "I have to", "please".

## Working with tasks

| To… | Do this |
|---|---|
| Start working on a task | Tap **Start**. It moves to *In progress* and records the start time. **Pause** moves it back. |
| Finish | Tap the circle on the left. Tap again to reopen. |
| Edit title, notes, date, time, priority, status | Tap the task |
| Delete | Tap the task → **Delete** (with Undo) |

## The sync pill

The pill at the top shows the sync state. Tap it to sync immediately.

| Pill | Meaning |
|---|---|
| **Synced just now** / **Synced 3 min ago** | Up to date with your PC |
| **2 to sync** | Changes waiting to be sent (normally gone in a second) |
| **Offline · 2 saved here** | Can't reach your PC. Your changes are safe on this device and are sent automatically later. |
| **Pair again** | The pairing code isn't accepted. Enter the code shown on the PC (Settings → Connect your phone). |
| **This device only** | Not paired. The app works fully, just without sync. |

Syncing happens right after every change, every 30 seconds while the app is open, and whenever you open or switch back to the app.

## Morning brief and reminders

Settings → **Morning brief & reminders** (these settings are stored on the PC, so they're shared by all devices):

| Setting | Default | What it does |
|---|---|---|
| Brief time | 10:00 | When the morning brief is sent |
| Morning brief on | on | Send the brief once a day at the brief time. If the PC was asleep then, it is sent when the PC wakes, up to 3 hours late; after that it is skipped for the day. |
| Also open TaskBridge on the PC at brief time | off | Opens the dashboard on the PC at brief time too |
| Phone notifications (ntfy address) | empty | Where to push the brief and reminders |
| Remind me when a task's time comes | on | A notification at the time of each timed task due today (sent up to 30 minutes late if the PC was asleep). Needs ntfy. |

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
3. In TaskBridge settings, enter `https://ntfy.sh/taskbridge-k3j9x2q7` and tap **Send a test brief**.

Tapping a notification opens TaskBridge. This uses the internet (ntfy.sh); topic names are public, so make yours hard to guess, or run your own ntfy server at home.

**No-setup alternative:** let the phone open TaskBridge at 10:00 by itself. iPhone: Shortcuts → Automation → Time of Day → Open App. Android: Modes & Routines (Samsung), MacroDroid or Tasker.

## Opening by itself on the PC

Setting **When I sign in / unlock my PC**:

| Choice | Behaviour |
|---|---|
| First time each day (default) | Opens once a day, the first time you sign in, unlock or wake the PC |
| Every time | Opens on every sign-in, unlock and wake |
| Never | The hub still runs and syncs; open TaskBridge from the desktop shortcut |

On Chrome or Edge, TaskBridge opens in its own app window. Otherwise it opens in your default browser.

## Settings reference

| Section | Settings |
|---|---|
| **Connect your phone** (PC only) | QR code, pairing code, which PC address to use |
| **Sync** | Status, pairing code, PC address (leave empty for automatic), **Sync now**, **Download everything again** |
| **Morning brief & reminders** | See above |
| **This device** | Device name, voice language, **Export tasks (JSON)** |

## Backups and export

- The hub keeps a **daily backup** of all tasks in `data/backups/` (the last 14 days).
- To recover from a backup, stop TaskBridge and run `python hub/server.py --restore data/backups/tasks-<date>.json`, then start it again. Your devices merge back anything newer they still have.
- **Export tasks (JSON)** in Settings downloads your tasks from the device you're on.
- To move to a new PC, copy the whole `data` folder to the new installation. Devices stay paired.
