/** Local-time date helpers. Dates are `YYYY-MM-DD`, times `HH:MM`. */

const pad = (n: number) => String(n).padStart(2, "0");

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function parseISODate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}

export function addDays(s: string, n: number): string {
  const d = parseISODate(s);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

export function dayDiff(a: string, b: string): number {
  return Math.round((parseISODate(a).getTime() - parseISODate(b).getTime()) / 86_400_000);
}

/** "Today", "Tomorrow", "Yesterday", "Mon 3 Dec", … */
export function dateLabel(s: string, today = todayISO()): string {
  const diff = dayDiff(s, today);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  const d = parseISODate(s);
  const opts: Intl.DateTimeFormatOptions =
    Math.abs(diff) < 7 ? { weekday: "long" } : { weekday: "short", day: "numeric", month: "short" };
  return d.toLocaleDateString(undefined, opts);
}

export function timeLabel(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date();
  d.setHours(h ?? 0, m ?? 0, 0, 0);
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function dateTimeLabel(iso: string): string {
  const d = new Date(iso);
  return `${dateLabel(toISODate(d))}, ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}

/** UTC ISO string → value for `<input type="datetime-local">`. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  return `${toISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** `<input type="datetime-local">` value → UTC ISO string. */
export function fromLocalInput(v: string): string {
  return new Date(v).toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function relativeFromNow(iso: string, now = Date.now()): string {
  const mins = Math.round((new Date(iso).getTime() - now) / 60_000);
  if (Math.abs(mins) < 1) return "now";
  const abs = Math.abs(mins);
  const str = abs < 60 ? `${abs}m` : abs < 1440 ? `${Math.round(abs / 60)}h` : `${Math.round(abs / 1440)}d`;
  return mins > 0 ? `in ${str}` : `${str} ago`;
}

export const WEEKDAYS_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function offsetLabel(min: number): string {
  if (min === 0) return "At time";
  if (min < 60) return `${min} min before`;
  if (min % 1440 === 0) return `${min / 1440} day${min === 1440 ? "" : "s"} before`;
  if (min % 60 === 0) return `${min / 60} hour${min === 60 ? "" : "s"} before`;
  return `${Math.floor(min / 60)}h ${min % 60}m before`;
}
