-- Daybit schema v1
CREATE TABLE task_lists (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  color       TEXT NOT NULL,
  icon        TEXT NOT NULL DEFAULT 'list',
  sort_order  INTEGER NOT NULL,
  created_at  TEXT NOT NULL
);

CREATE TABLE tasks (
  id                    TEXT PRIMARY KEY,
  list_id               TEXT NOT NULL REFERENCES task_lists(id) ON DELETE CASCADE,
  title                 TEXT NOT NULL,
  notes                 TEXT NOT NULL DEFAULT '',
  priority              INTEGER NOT NULL DEFAULT 0,
  due_date              TEXT,
  due_time              TEXT,
  remind_offset_minutes INTEGER,
  checklist_json        TEXT NOT NULL DEFAULT '[]',
  completed_at          TEXT,
  sort_order            INTEGER NOT NULL,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);
CREATE INDEX idx_tasks_list ON tasks(list_id, sort_order);
CREATE INDEX idx_tasks_due ON tasks(due_date);

CREATE TABLE routines (
  id             TEXT PRIMARY KEY,
  title          TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  icon           TEXT NOT NULL DEFAULT 'repeat',
  color          TEXT NOT NULL,
  schedule_json  TEXT NOT NULL,
  reminder_time  TEXT,
  enabled        INTEGER NOT NULL DEFAULT 1,
  mascot_message TEXT,
  sort_order     INTEGER NOT NULL,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

CREATE TABLE routine_completions (
  routine_id   TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  date         TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  PRIMARY KEY (routine_id, date)
);

CREATE TABLE reminders (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  notes        TEXT NOT NULL DEFAULT '',
  kind         TEXT NOT NULL CHECK (kind IN ('reminder', 'event')),
  starts_at    TEXT NOT NULL,
  offsets_json TEXT NOT NULL DEFAULT '[0]',
  dismissed    INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX idx_reminders_start ON reminders(starts_at);

-- Snoozed alerts re-fire at `until`.
CREATE TABLE alert_snoozes (
  key          TEXT PRIMARY KEY,
  source       TEXT NOT NULL,
  source_id    TEXT NOT NULL,
  title        TEXT NOT NULL,
  body         TEXT NOT NULL,
  mascot_event TEXT NOT NULL,
  until        TEXT NOT NULL
);

-- De-duplicates fired alerts across ticks and restarts.
CREATE TABLE alert_log (
  key      TEXT PRIMARY KEY,
  fired_at TEXT NOT NULL
);

-- Metadata only; artwork lives in <app-data>/mascots/<id>/mascot.json
CREATE TABLE mascots (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  asset_path     TEXT NOT NULL,
  format_version INTEGER NOT NULL,
  width          INTEGER NOT NULL,
  height         INTEGER NOT NULL,
  is_sample      INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);
