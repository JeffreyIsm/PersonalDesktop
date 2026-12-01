-- v2: one-off "reminder" items are now plain events (one-off to-dos belong in
-- Tasks), and reminders the user missed are kept until handled.
UPDATE reminders SET kind = 'event' WHERE kind = 'reminder';

CREATE TABLE missed_alerts (
  key          TEXT PRIMARY KEY,   -- same key as alert_log, so one entry per alert
  source       TEXT NOT NULL,      -- task | routine | reminder
  source_id    TEXT NOT NULL,
  title        TEXT NOT NULL,
  body         TEXT NOT NULL,
  due_at       TEXT NOT NULL,      -- when the thing was due (UTC, RFC 3339)
  missed_at    TEXT NOT NULL,
  reason       TEXT NOT NULL       -- short, user-facing explanation
);
CREATE INDEX idx_missed_source ON missed_alerts(source, source_id);
