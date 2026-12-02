import { useEffect, useMemo, useState } from "react";
import { BellOff, ChevronLeft, ChevronRight } from "lucide-react";
import { useUi } from "@/app/uiStore";
import { errorMessage } from "@/shared/api/ipc";
import { useQuery } from "@/shared/hooks/useQuery";
import { Button, CheckCircle, IconButton, SectionLabel } from "@/shared/ui/primitives";
import { NamedIcon } from "@/shared/ui/NamedIcon";
import { toast } from "@/shared/ui/toast";
import { cn } from "@/shared/lib/cn";
import { WEEKDAYS_SHORT, dateLabel, parseISODate, timeLabel, todayISO } from "@/shared/lib/dates";
import { tasksApi } from "@/features/tasks/api";
import { TaskRow } from "@/features/tasks/TaskRow";
import { TaskEditor } from "@/features/tasks/TaskEditor";
import { routinesApi } from "@/features/routines/api";
import { EventList } from "@/features/reminders/EventList";
import { EventEditor } from "@/features/reminders/EventEditor";
import type { Reminder, RoutineOccurrence, Task } from "@/shared/types";
import { calendarApi } from "./api";
import { EMPTY_DAY, KINDS, dayEntries, groupByDay, missedKind, monthGrid, monthStart, shiftMonth, type DayItems, type Kind } from "./grid";

const KIND_META: Record<Kind, { label: string; color: string }> = {
  tasks: { label: "Tasks", color: "var(--accent)" },
  events: { label: "Events", color: "var(--info)" },
  routines: { label: "Routines", color: "var(--success)" },
};

/** Which kinds are shown is a per-device view preference. */
const FILTER_KEY = "tickbit.calendar.filters";

function loadFilters(): Kind[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(FILTER_KEY) ?? "null");
    if (Array.isArray(saved)) {
      const kinds = KINDS.filter((k) => saved.includes(k));
      if (kinds.length) return kinds;
    }
  } catch {
    // Storage unavailable or corrupt: fall back to showing everything.
  }
  return [...KINDS];
}

function saveFilters(kinds: Kind[]) {
  try {
    localStorage.setItem(FILTER_KEY, JSON.stringify(kinds));
  } catch {
    // Not critical; the filter just won't be remembered.
  }
}

export default function CalendarPage() {
  const today = todayISO();
  // Opened from elsewhere (e.g. a day bar on Daily) on a specific date?
  const [month, setMonth] = useState(() => monthStart(useUi.getState().calendarFocus ?? today));
  const [selected, setSelected] = useState(() => useUi.getState().calendarFocus ?? today);
  useEffect(() => useUi.setState({ calendarFocus: null }), []);
  const [shown, setShown] = useState<Kind[]>(loadFilters);
  const [task, setTask] = useState<{ open: boolean; task: Task | null }>({ open: false, task: null });
  const [event, setEvent] = useState<{ open: boolean; event: Reminder | null }>({ open: false, event: null });

  const grid = useMemo(() => monthGrid(month), [month]);
  const from = grid[0]!;
  const to = grid[grid.length - 1]!;
  const { data, setData } = useQuery(() => calendarApi.range(from, to), ["tasks", "routines", "reminders"], [from, to]);
  const lists = useQuery(tasksApi.lists, ["tasks"]);
  const listById = useMemo(() => new Map((lists.data ?? []).map((l) => [l.id, l])), [lists.data]);

  // Ignore a response for a different month while the new one loads.
  const current = data && data.from === from && data.to === to ? data : null;
  const days = useMemo(() => (current ? groupByDay(current) : new Map<string, DayItems>()), [current]);
  const day = days.get(selected) ?? EMPTY_DAY;
  const thisMonth = month.slice(0, 7);
  const isPast = selected < today;
  const missedHere = day.missed.filter((m) => shown.includes(missedKind(m)));

  const toggleKind = (k: Kind) => {
    const next = shown.includes(k) ? shown.filter((x) => x !== k) : KINDS.filter((x) => x === k || shown.includes(x));
    if (next.length === 0) return; // keep at least one kind visible
    setShown(next);
    saveFilters(next);
  };

  const goTo = (m: string, pick?: string) => {
    setMonth(m);
    if (pick) setSelected(pick);
  };

  const toggleTask = async (t: Task, v: boolean) => {
    setData((d) => d && { ...d, tasks: d.tasks.map((x) => (x.id === t.id ? { ...x, completedAt: v ? new Date().toISOString() : null } : x)) });
    await tasksApi.setCompleted(t.id, v).catch((e) => toast.error(errorMessage(e)));
  };
  const toggleRoutine = async (o: RoutineOccurrence, v: boolean) => {
    setData(
      (d) => d && { ...d, routines: d.routines.map((x) => (x.routineId === o.routineId && x.date === o.date ? { ...x, completed: v } : x)) },
    );
    await routinesApi.setCompleted(o.routineId, v, o.date).catch((e) => toast.error(errorMessage(e)));
  };

  const monthTitle = parseISODate(month).toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const selectedTitle = parseISODate(selected).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  const visibleCount = dayEntries(day, selected, today, shown).length + missedHere.length;

  return (
    <div className="flex flex-col pt-1">
      <div className="flex items-center justify-between gap-2 px-1 pb-2">
        <h1 className="truncate font-display text-[21px] font-semibold tracking-tight">{monthTitle}</h1>
        <div className="flex shrink-0 items-center gap-1">
          <IconButton label="Previous month" size="sm" onClick={() => goTo(shiftMonth(month, -1))}>
            <ChevronLeft size={15} />
          </IconButton>
          <Button size="sm" variant="ghost" onClick={() => goTo(monthStart(today), today)}>
            Today
          </Button>
          <IconButton label="Next month" size="sm" onClick={() => goTo(shiftMonth(month, 1))}>
            <ChevronRight size={15} />
          </IconButton>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 px-1 pb-3" role="group" aria-label="Show on calendar">
        {KINDS.map((k) => {
          const on = shown.includes(k);
          return (
            <button
              key={k}
              aria-pressed={on}
              onClick={() => toggleKind(k)}
              className={cn(
                "flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors duration-150",
                on ? "border-line-strong bg-surface-2 text-fg" : "border-line text-faint hover:text-muted",
              )}
            >
              <span
                className={cn("size-2 rounded-full transition-opacity duration-150", !on && "opacity-35")}
                style={{ backgroundColor: KIND_META[k].color }}
              />
              {KIND_META[k].label}
            </button>
          );
        })}
      </div>

      <div className="@container">
        <div className="grid grid-cols-7 gap-1 pb-1">
          {WEEKDAYS_SHORT.map((d) => (
            <span key={d} className="text-center text-[10.5px] font-medium text-faint">
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {grid.map((date) => {
            const items = dayEntries(days.get(date) ?? EMPTY_DAY, date, today, shown);
            const inMonth = date.startsWith(thisMonth);
            const isToday = date === today;
            const isSelected = date === selected;
            const missedCount = items.filter((i) => i.state === "missed").length;
            const openKinds = KINDS.filter((k) => items.some((i) => i.kind === k && i.state === "open"));
            const allDone = items.length > 0 && missedCount === 0 && openKinds.length === 0;
            return (
              <button
                key={date}
                onClick={() => setSelected(date)}
                aria-label={`${parseISODate(date).toLocaleDateString(undefined, { day: "numeric", month: "long" })}, ${items.length} item${items.length === 1 ? "" : "s"}${missedCount ? `, ${missedCount} missed` : ""}`}
                aria-pressed={isSelected}
                className={cn(
                  "flex h-12 flex-col items-center gap-1 rounded-lg border pt-1 transition-colors duration-150 @lg:h-auto @lg:min-h-[84px] @lg:items-stretch @lg:px-1",
                  isSelected ? "border-line-strong bg-surface-3" : "border-transparent hover:bg-surface-2",
                  !inMonth && "opacity-45",
                )}
              >
                <span
                  className={cn(
                    "flex size-[22px] shrink-0 items-center justify-center rounded-full text-[12px] tabular-nums @lg:self-start",
                    isToday ? "bg-accent font-semibold text-accent-fg" : "text-muted",
                  )}
                >
                  {Number(date.slice(8))}
                </span>
                {/* Narrow: red if anything was missed, a dot per kind still open, hollow when all done. */}
                <span className="flex gap-[3px] @lg:hidden">
                  {missedCount > 0 && <span className="size-[5px] rounded-full bg-danger" />}
                  {openKinds.map((k) => (
                    <span key={k} className="size-[5px] rounded-full" style={{ backgroundColor: KIND_META[k].color }} />
                  ))}
                  {allDone && <span className="size-[5px] rounded-full border border-faint" />}
                </span>
                {/* Wide: the first few titles. */}
                <span className="hidden min-w-0 flex-col gap-0.5 @lg:flex">
                  {items.slice(0, 3).map((i) => (
                    <span
                      key={i.key}
                      className={cn(
                        "truncate rounded px-1 text-left text-[10.5px] leading-[16px]",
                        i.state === "done" && "text-faint line-through",
                        i.state === "missed" && "text-danger",
                      )}
                      style={{
                        backgroundColor: `color-mix(in srgb, ${i.state === "missed" ? "var(--danger)" : KIND_META[i.kind].color} 16%, transparent)`,
                      }}
                    >
                      {i.title}
                    </span>
                  ))}
                  {items.length > 3 && <span className="px-1 text-left text-[10px] text-faint">+{items.length - 3} more</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <SectionLabel>
        {dateLabel(selected, today)}
        {dateLabel(selected, today) !== selectedTitle && <span className="font-normal normal-case tracking-normal"> · {selectedTitle}</span>}
      </SectionLabel>
      {!current ? null : visibleCount === 0 ? (
        <p className="px-1 text-[12.5px] text-faint">Nothing here{shown.length < KINDS.length ? " with these filters" : ""}.</p>
      ) : (
        <div className="flex flex-col gap-0.5">
          {missedHere.map((m) => (
            <div key={`${m.source}${m.sourceId}`} className="flex items-center gap-2.5 rounded-xl px-2.5 py-2">
              <BellOff size={15} className="shrink-0 text-danger" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] text-danger">{m.title}</p>
                <p className="text-[11.5px] text-faint">
                  Missed {m.source === "task" ? "task" : "event"} reminder{m.reason ? ` · ${m.reason}` : ""}
                </p>
              </div>
              {m.time && <span className="text-[11.5px] tabular-nums text-faint">{timeLabel(m.time)}</span>}
            </div>
          ))}
          {shown.includes("events") && day.events.length > 0 && <EventList items={day.events} onOpen={(r) => setEvent({ open: true, event: r })} />}
          {shown.includes("routines") &&
            day.routines.map((o) => (
              <div key={o.routineId} className="flex items-center gap-2.5 rounded-xl px-2.5 py-2">
                {o.date <= today ? (
                  <CheckCircle checked={o.completed} color={o.color} label={`Mark ${o.title} done`} onChange={(v) => void toggleRoutine(o, v)} />
                ) : (
                  <span className="size-[18px] shrink-0" />
                )}
                <span className="shrink-0" style={{ color: o.color }}>
                  <NamedIcon name={o.icon} size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-[13.5px]", o.completed && "text-faint line-through", isPast && !o.completed && "text-danger")}>
                    {o.title}
                  </p>
                  {isPast && !o.completed && <p className="text-[11.5px] text-faint">Missed{o.reason ? ` · ${o.reason}` : ""}</p>}
                </div>
                {o.time && <span className="text-[11.5px] tabular-nums text-faint">{timeLabel(o.time)}</span>}
              </div>
            ))}
          {shown.includes("tasks") &&
            day.tasks.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                listColor={listById.get(t.listId)?.color}
                showList={listById.get(t.listId)?.name}
                onToggle={(v) => void toggleTask(t, v)}
                onOpen={() => setTask({ open: true, task: t })}
              />
            ))}
        </div>
      )}

      <TaskEditor open={task.open} task={task.task} lists={lists.data ?? []} defaultDueDate={selected} onClose={() => setTask({ open: false, task: null })} />
      <EventEditor open={event.open} reminder={event.event} onClose={() => setEvent({ open: false, event: null })} />
    </div>
  );
}
