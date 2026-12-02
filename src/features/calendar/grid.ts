import { addDays, parseISODate, toISODate } from "@/shared/lib/dates";
import type { CalendarMissed, CalendarRange, Reminder, RoutineOccurrence, Task } from "@/shared/types";

export type Kind = "tasks" | "events" | "routines";
export const KINDS: readonly Kind[] = ["tasks", "events", "routines"];

/** First day (YYYY-MM-01) of the month containing `iso`. */
export function monthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

/** The first day of the month `n` months away from `start`. */
export function shiftMonth(start: string, n: number): string {
  const d = parseISODate(start);
  return toISODate(new Date(d.getFullYear(), d.getMonth() + n, 1));
}

/** Monday-first weeks covering the month: 4–6 rows of 7 dates. */
export function monthGrid(start: string): string[] {
  const first = parseISODate(start);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Math.ceil((lead + days) / 7) * 7;
  const from = addDays(start, -lead);
  return Array.from({ length: cells }, (_, i) => addDays(from, i));
}

export interface DayItems {
  tasks: Task[];
  events: Reminder[];
  routines: RoutineOccurrence[];
  missed: CalendarMissed[];
}

export const EMPTY_DAY: DayItems = { tasks: [], events: [], routines: [], missed: [] };

export type ItemState = "open" | "done" | "missed";

export interface DayEntry {
  key: string;
  kind: Kind;
  title: string;
  state: ItemState;
}

/** Which filter a missed reminder belongs to. */
export function missedKind(m: CalendarMissed): Kind {
  return m.source === "task" ? "tasks" : m.source === "routine" ? "routines" : "events";
}

/**
 * A day's entries for the visible kinds, with a done/missed/open state.
 * Past routines and tasks that weren't done count as missed; a missed reminder
 * marks its task or event, or shows on its own if that item is gone.
 */
export function dayEntries(day: DayItems, date: string, today: string, shown: readonly Kind[], now = Date.now()): DayEntry[] {
  const past = date < today;
  const missedIds = new Set(day.missed.map((m) => m.sourceId));
  const out: DayEntry[] = [];
  if (shown.includes("events"))
    for (const e of day.events) {
      const state: ItemState = missedIds.has(e.id) ? "missed" : e.dismissed || new Date(e.startsAt).getTime() < now ? "done" : "open";
      out.push({ key: `e${e.id}`, kind: "events", title: e.title, state });
    }
  if (shown.includes("routines"))
    for (const r of day.routines)
      out.push({ key: `r${r.routineId}`, kind: "routines", title: r.title, state: r.completed ? "done" : past ? "missed" : "open" });
  if (shown.includes("tasks"))
    for (const t of day.tasks) {
      const state: ItemState = t.completedAt ? "done" : past || missedIds.has(t.id) ? "missed" : "open";
      out.push({ key: `t${t.id}`, kind: "tasks", title: t.title, state });
    }
  const present = new Set([...day.events.map((e) => e.id), ...day.tasks.map((t) => t.id)]);
  for (const m of day.missed)
    if (!present.has(m.sourceId) && shown.includes(missedKind(m)))
      out.push({ key: `m${m.source}${m.sourceId}`, kind: missedKind(m), title: m.title, state: "missed" });
  return out;
}

/** Buckets a range's items by local date. */
export function groupByDay(range: CalendarRange): Map<string, DayItems> {
  const map = new Map<string, DayItems>();
  const at = (date: string) => {
    let day = map.get(date);
    if (!day) {
      day = { tasks: [], events: [], routines: [], missed: [] };
      map.set(date, day);
    }
    return day;
  };
  for (const t of range.tasks) if (t.dueDate) at(t.dueDate).tasks.push(t);
  for (const e of range.events) at(toISODate(new Date(e.startsAt))).events.push(e);
  for (const r of range.routines) at(r.date).routines.push(r);
  for (const m of range.missed) at(m.date).missed.push(m);
  return map;
}
