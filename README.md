# TickBit

A lightweight desktop productivity companion: tasks, daily routines, reminders, and a customizable animated pixel-art mascot that lives on your desktop.

Built with **Tauri 2 · React 19 · TypeScript (strict) · Vite · Tailwind CSS v4 · Rust · SQLite**. Runs on **Windows and macOS**.

## Features

- **Daily view** combining today's routines, due/overdue tasks, upcoming events, and a 7-day progress strip.
- **Tasks**: multiple lists (Personal, Work, University by default), priorities, due date/time with reminders, checklists with progress, drag-to-reorder, collapsible completed section.
- **Routines**: daily, weekly, selected weekdays, every-N-days, monthly schedules; reminder times; enable/disable; per-day completion history, streaks, 30-day completion rate; automatically "reset" each scheduled day.
- **Calendar** tab: month view of tasks, events and routines, with filters to show any combination; tick things off for a chosen day.
- **History**: every finished day is saved (routines done or missed, missed reminders and why). Past days in the Calendar show exactly what happened, even after a routine is edited or deleted. Click a day bar on Daily to open it.
- **Events** tab for meetings, classes and appointments, each with one or more alerts ("Meeting in 5 minutes"), snooze, dismiss. (One-off to-dos are tasks with a due time.)
- **Missed reminders**: if the mascot leaves without a response, couldn't appear (off, quiet hours, fullscreen app), or TickBit wasn't running, the reminder shows in red on Daily (with a badge) until you complete or clear it.
- **Desktop mascot**: a transparent, frameless, always-on-top, non-focus-stealing window that appears for due routines/tasks/events, celebrates completions, and occasionally drops by with encouragement. Click it, double-click to open TickBit, right-click to dismiss. Speech-bubble buttons: Done / Snooze / Open. Transparent areas are click-through.
- **Separate settings** for scheduled vs. random appearances: frequency, max per day, active hours, quiet hours, cooldown after closing a visit early, corner (or a random corner each visit), monitor, size, display time, fullscreen avoidance, plus a live placement preview.
- **Random lines**: your own list of things the mascot says on random visits (reminders, jokes, facts, quotes).
- **Sound effects**: synthesized 8-bit jingles for visits, reminders, celebrations and clicks, with volume control (silent on random visits by default).
- **Mascot Studio** (its own window): pixel canvas (16–64 px), pencil/eraser/fill/eyedropper, mirror drawing, palette editing, layers (visibility, opacity, reorder), frames (add/duplicate/delete/drag-reorder, per-frame duration), onion skin, animation speed/loop, live preview, undo/redo, event→animation mapping, per-mascot voice lines, canvas resize, import/export.
- **Create with AI**: describe a character, copy a ready-made prompt into Claude/ChatGPT, then drop the returned zip of PNG frames into TickBit; it becomes a normal, editable mascot (crisp scaling, palette, animations, voice lines).
- **Three original sample mascots** (Mochi, Bolt, Sprout), each with 10 animations: Idle, Happy, Excited, Thinking, Confused, Sleepy, Sad, Encouraging, Celebrating, Reminding.
- **Desktop integration**: frameless resizable floating window with adjustable opacity, dark/light/auto themes, accent colors, always-on-top toggle, remembered size/position (multi-monitor aware), system tray (show/hide, add task, mascot actions, quit), close-to-tray, launch at login, global shortcut (default `Ctrl/Cmd+Alt+Space`), single-instance.

## Run locally

Prerequisites: Node 20+, Rust (stable), and the platform's Tauri prerequisites
(Windows: Visual Studio C++ Build Tools + WebView2, both preinstalled on Windows 11; macOS: Xcode Command Line Tools).

```bash
npm install
npm run app:dev        # starts Vite + the Tauri app with hot reload
```

Useful scripts:

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Strict TypeScript check |
| `npm test` | Frontend unit tests (Vitest) |
| `npm run test:rust` | Rust unit tests (repositories, schedules, alerts, mascot format) |
| `npm run check:rust` | `cargo check` |
| `npm run test:desktop` | Windows end-to-end check of the desktop mascot on the real screen (needs `npm run app:build` first and TickBit quit; moves the mouse for ~1 min) |
| `npm run generate:mascots` | Rebuild the bundled sample mascots |
| `npm run generate:icons` | Rebuild app icons from the pixel-art source |

> Windows + Git Bash tip: if Vitest reports `Cannot read properties of undefined (reading 'config')`, your shell is using a lowercase drive path (`d:\…`). Run from PowerShell/cmd or `cd /D/...` so the drive letter is uppercase.

## Build installers

```bash
npm run app:build
```

- **Windows** → `src-tauri/target/release/bundle/nsis/TickBit_0.1.0_x64-setup.exe` (per-user installer) and `src-tauri/target/release/bundle/msi/TickBit_0.1.0_x64_en-US.msi`.
- **macOS** (must be built on a Mac) → `src-tauri/target/release/bundle/dmg/TickBit_0.1.0_aarch64.dmg` and `…/macos/TickBit.app`.

`.github/workflows/build.yml` builds both on GitHub Actions (push a `v*` tag or run it manually) and uploads the installers as artifacts, so a friend on macOS can get a build without setting up Rust.

Unsigned builds: Windows SmartScreen will warn on first run ("More info → Run anyway"); on macOS right-click the app → Open the first time (or sign/notarize with your Apple Developer ID).

## Releasing an update

TickBit updates itself from this repo's GitHub Releases. Pushing code does **not** update anyone; only a version tag does.

1. Commit your changes, then bump the version and tag it in one step:
   ```bash
   npm version patch        # 0.1.0 → 0.1.1 (or: minor / major), creates commit + tag v0.1.1
   git push --follow-tags
   ```
2. The **Release** workflow builds signed Windows/macOS installers and publishes them with `latest.json`.
3. Installed copies check about a minute after startup and once a day (first moment after midnight). The update downloads in the background and the user clicks **Restart to update**.

One-time setup: add two repository secrets (Settings → Secrets and variables → Actions):
`TAURI_SIGNING_PRIVATE_KEY` (contents of your private key file) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
Keep the key and password backed up privately — if you lose them, existing installs can no longer verify new updates. Never commit them.

Local `npm run app:build` keeps working without the key (update signing is only enabled in the release workflow via `src-tauri/tauri.release.conf.json`).

Only copies that already include the updater (0.1.1+) update themselves; anyone on an older build needs the new installer once.

## Where things live

- App data (database, mascots, logs): Windows `%APPDATA%\dev.daybit.desktop\`, macOS `~/Library/Application Support/dev.daybit.desktop/`. (The folder keeps the app's original working name, Daybit, so existing data carries over.)
  - `daybit.sqlite3` — tasks, routines, reminders, settings, mascot metadata.
  - `mascots/<id>/mascot.json` — mascot artwork (never stored in the database).
- Exported mascots are single `.tickbit-mascot.json` files (format: [docs/MASCOT_FORMAT.md](docs/MASCOT_FORMAT.md)).

## Reminders and quitting

Reminders (delivered by the mascot) and random visits run in the background **as long as TickBit is running**, including when the window is closed to the tray. If you choose **Quit**, nothing runs until you open TickBit again. Enable **Launch at login** (Settings) so reminders resume after a reboot. Alerts are delivered up to 15 minutes late (e.g. after sleep), then skipped rather than flooding you.

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for module boundaries, data flow, how to add a feature, and how the codebase is prepared for future AI/agent features.
