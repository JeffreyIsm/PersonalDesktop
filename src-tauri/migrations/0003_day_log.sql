-- A permanent record of each finished day: which routines were scheduled and
-- whether they were done, plus reminders that were missed (with the reason).
-- Written once at midnight, so editing or deleting a routine later never
-- rewrites the past. No foreign keys on purpose: history outlives its source.
CREATE TABLE day_log (
  date       TEXT NOT NULL,   -- local YYYY-MM-DD
  source     TEXT NOT NULL,   -- 'routine' | 'task' | 'reminder'
  source_id  TEXT NOT NULL,
  title      TEXT NOT NULL,
  icon       TEXT,
  color      TEXT,
  time       TEXT,            -- HH:MM, if it had one
  status     TEXT NOT NULL CHECK (status IN ('done', 'missed')),
  reason     TEXT,            -- why a reminder was missed, when known
  PRIMARY KEY (date, source, source_id)
);
