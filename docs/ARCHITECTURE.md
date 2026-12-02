# Architecture

TickBit is a **modular monolith**: one process, one database, but code organized into features with narrow, explicit dependencies.

```
┌───────────────────────── Webviews (React) ─────────────────────────┐
│ main window (index.html)  mascot overlay (mascot.html)  studio      │
│        │ typed invoke() wrappers in features/*/api.ts                │
└────────┼──────────────────────────────────────────────────────────┬─┘
         ▼  capability-scoped commands                     events ▲
┌──────────────────────────── Rust (Tauri) ─────────────────────────┴─┐
│ features/*/commands.rs → validate → repo.rs (SQL) → emit events     │
│ scheduler.rs (background thread) → alerts → mascot overlay          │
│ platform/ (overlay window, tray, shortcuts, autostart, fullscreen)  │
│ db/ (SQLite + versioned migrations)     mascot assets on disk       │
└─────────────────────────────────────────────────────────────────────┘
```

## Frontend (`src/`)

| Path | Responsibility |
| --- | --- |
| `entries/` | One entry per window. Each window loads only what it needs (the overlay bundle is tiny). |
| `app/` | Main-window shell: titlebar, navigation, `routes.ts` registry. |
| `features/<name>/` | Everything for one domain: `api.ts` (backend calls), components, pages, local logic. |
| `features/mascots/engine/` | Framework-free mascot engine: format types, RLE codec, decode/encode, compositing, animation timing. Used by the gallery, overlay and studio. |
| `features/mascot-editor/` | The Studio: immutable editor store with undo/redo, pure pixel tools, panels. |
| `shared/` | Reusable UI primitives, IPC/event helpers, date utils, DTO types. No feature imports. |
| `features/history/` | Day history: at midnight (or on next start) each finished day's routines (done/missed) and missed reminders (with reason) are written to `day_log`. Past days are read from it, so editing or deleting a routine never rewrites the past. ~0.5 MB/year. |
| `features/calendar/` | Month view over tasks, events and routine occurrences (`calendar_range` read model, max 62 days per request). |
| `features/{notes,ai,automation}/` | Reserved for future modules (README only). |

Rules of thumb:
- Features may import from `shared/` and from another feature's **public** pieces (its `api.ts`, components meant for reuse). `shared/` never imports features.
- All backend access goes through `shared/api/ipc.ts#call` so errors are normalized.
- Cross-window consistency is event-driven: any mutation emits `data://changed {domain}`, and `useQuery(loader, domains)` refreshes automatically in every window.

## Backend (`src-tauri/src/`)

| Path | Responsibility |
| --- | --- |
| `core/` | Event names, time helpers, input validation. |
| `db/` | Connection (mutex-guarded), `migrations.rs` + `migrations/*.sql`. Forward-only, versioned. |
| `features/<name>/model.rs` | DTOs + input validation (`validated()` on every input type). |
| `features/<name>/repo.rs` | SQL only. Functions take `&Connection`, so they are unit-testable with an in-memory DB. |
| `features/<name>/commands.rs` | Thin Tauri commands: validate → repo → side effects (emit events, celebrate). |
| `features/reminders/alerts.rs` | Pure "what is due at instant T" computation (time injected → testable). |
| `features/mascots/{format,store}.rs` | Mascot format validation (incl. pixel decoding) and on-disk asset store. |
| `platform/` | OS integrations. Windows-only code is behind `#[cfg(windows)]` with macOS fallbacks. |
| `scheduler.rs` | Background loop (20 s tick): due alerts, snoozes, random visits, day rollover. |

### Security

- **Capabilities per window** (`src-tauri/capabilities/`): every app command is registered as a permission in `build.rs`; the overlay may only read mascots/settings and report its own state; the studio only gets mascot commands. No filesystem, shell, or HTTP plugins are exposed to any webview.
- File import/export uses **native dialogs opened from Rust**; paths never come from the webview.
- Mascot asset paths are derived from validated UUIDs, so they cannot escape the mascots directory.
- Strict CSP (`tauri.conf.json`), no remote content.
- All inputs validated in Rust (lengths, ranges, formats) even though the UI validates too.

## Data

- SQLite (`rusqlite`, bundled). Tables: `task_lists`, `tasks`, `routines`, `routine_completions`, `reminders`, `alert_snoozes`, `alert_log` (de-duplication), `mascots` (metadata only), `settings` (JSON values with defaults → forward compatible).
- Mascot artwork: `<app-data>/mascots/<id>/mascot.json` (see `MASCOT_FORMAT.md`). Samples ship as bundle resources and are copied on first run.

## Adding a feature (e.g. notes)

1. **Migration**: add `migrations/0002_notes.sql` and a new entry in `db/migrations.rs` (never edit shipped migrations).
2. **Rust**: `features/notes/{model,repo,commands}.rs`, register in `features/mod.rs`, add commands to `generate_handler!` in `lib.rs` and to `COMMANDS` in `build.rs`, then grant `allow-…` permissions in the relevant capability file.
3. **Frontend**: `src/features/notes/{api.ts,NotesPage.tsx}`, add one line to `src/app/routes.ts`.
4. Emit `data_changed(&app, Domain::Notes)` after mutations; use `useQuery(loader, ["notes"])` in the UI.

## Future AI readiness (not implemented)

The structure is chosen so an AI module can be added without rewrites:

- **Tool registry over services, not UI.** Repositories and validated input types (`TaskInput`, `RoutineInput`, …) are already UI-independent. A future `features/ai/tools.rs` can expose them as tools with JSON schemas, calling the same `validated()` + repo functions the commands use.
- **Permission-controlled actions.** Tools would be declared with a required permission (e.g. `tasks:write`, `calendar:read`); a per-tool user grant table in SQLite plus an explicit confirmation step for destructive actions. No tool gets raw filesystem/shell access; system actions go through narrowly scoped functions in `platform/`.
- **Multiple providers.** A `Provider` trait (`complete(messages, tools) -> stream`) with one implementation per vendor, selected in settings. Network calls happen in Rust, never from the webview (keeps CSP strict).
- **Secrets.** API keys go in the OS credential store (Windows Credential Manager / macOS Keychain, e.g. via the `keyring` crate), never in SQLite, config files or source.
- **Persistent conversations.** `conversations` + `messages` tables via a new migration; tool calls/results stored as JSON rows for auditability.
- **Agent runtime.** A bounded loop (max steps, timeouts, cancellation) running in a Tokio task, emitting progress events to the UI the same way the scheduler does.
- **Mascot integration.** Agents can surface results through the existing overlay (`platform::overlay::request`) with a new event key (e.g. `aiSuggestion`); old mascots fall back gracefully via the event fallback chain.
