# Changelog

All notable changes to TaskBridge are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## Unreleased

### Added
- `--restore FILE` command: restores the task list from a daily backup, keeps the replaced file as `backups/pre-restore-<time>.json`, and gives the data a new sync epoch so devices merge back anything newer.
- `--version` command-line option.
- `Uninstall TaskBridge.bat` for Windows.
- End-to-end test (`tests/e2e/sync.e2e.js`): a real hub with a PC browser and an emulated Android phone.
- Release build script (`scripts/build/build_release.py`) that makes the cross-platform zip and the Windows zip with a pinned, checksum-verified Python.
- Documentation in `docs/`: getting started, user guide, configuration, architecture, sync protocol and API, security, troubleshooting, development.
- Project files: MIT license, contributing guide, security policy, third-party notices, CI workflow, issue and pull-request templates, `.editorconfig`, `.gitattributes`.

### Changed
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
