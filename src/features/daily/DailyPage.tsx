import { useMemo, useState } from "react";
import { call, errorMessage } from "@/shared/api/ipc";
import { useQuery } from "@/shared/hooks/useQuery";
import { SectionLabel } from "@/shared/ui/primitives";
import { useUi } from "@/app/uiStore";
import { toast } from "@/shared/ui/toast";
import { cn } from "@/shared/lib/cn";
import { parseISODate, todayISO } from "@/shared/lib/dates";
import { tasksApi } from "@/features/tasks/api";
import { TaskRow } from "@/features/tasks/TaskRow";
import { TaskEditor } from "@/features/tasks/TaskEditor";
import { RoutineCard } from "@/features/routines/RoutineCard";
import { RoutineEditor } from "@/features/routines/RoutineEditor";
import { routinesApi } from "@/features/routines/api";
import { EventEditor } from "@/features/reminders/EventEditor";
import { MissedList } from "@/features/reminders/MissedList";
import { EventList } from "@/features/reminders/EventList";
import type { DailyOverview, Reminder, RoutineView, Task } from "@/shared/types";

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Burning the midnight oil";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function ProgressRing({ value, size = 46 }: { value: number; size?: number }) {
  const r = (size - 6) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={4} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={4}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - value)}
        style={{ transition: "stroke-dashoffset 600ms cubic-bezier(0.22,1,0.36,1)" }}
      />
    </svg>
  );
}

function ViewAll({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="text-[11.5px] font-medium text-faint transition-colors hover:text-fg">
      {label}
    </button>
  );
}

export default function DailyPage() {
  const { data, setData } = useQuery(() => call<DailyOverview>("daily_overview"), ["tasks", "routines", "reminders"]);
  const lists = useQuery(tasksApi.lists, ["tasks"]);
  const [task, setTask] = useState<{ open: boolean; task: Task | null }>({ open: false, task: null });
  const [routine, setRoutine] = useState<{ open: boolean; routine: RoutineView | null }>({ open: false, routine: null });
  const [reminder, setReminder] = useState<{ open: boolean; reminder: Reminder | null }>({ open: false, reminder: null });

  const listColor = useMemo(() => new Map((lists.data ?? []).map((l) => [l.id, l])), [lists.data]);
  const tasks = data?.tasks ?? [];
  const routines = data?.routines ?? [];
  const total = tasks.length + routines.length;
  const done = tasks.filter((t) => t.completedAt).length + routines.filter((r) => r.completedToday).length;
  const today = todayISO();
  const setRoute = useUi((s) => s.setRoute);
  const openCalendar = useUi((s) => s.openCalendar);

  const toggleTask = async (t: Task, v: boolean) => {
    setData((d) => d && { ...d, tasks: d.tasks.map((x) => (x.id === t.id ? { ...x, completedAt: v ? new Date().toISOString() : null } : x)) });
    await tasksApi.setCompleted(t.id, v).catch((e) => toast.error(errorMessage(e)));
  };
  const toggleRoutine = async (r: RoutineView, v: boolean) => {
    setData((d) => d && { ...d, routines: d.routines.map((x) => (x.id === r.id ? { ...x, completedToday: v } : x)) });
    await routinesApi.setCompleted(r.id, v).catch((e) => toast.error(errorMessage(e)));
  };

  const dateTitle = parseISODate(today).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="flex flex-col pt-1">
      <div className="flex items-center justify-between gap-3 px-1 pb-2">
        <div className="min-w-0">
          <p className="text-[12px] font-medium text-faint">{greeting()}</p>
          <h1 className="truncate font-display text-[21px] font-semibold tracking-tight">{dateTitle}</h1>
        </div>
        <div className="relative flex shrink-0 items-center justify-center" title={`${done} of ${total} done`}>
          <ProgressRing value={total ? done / total : 0} />
          <span className="absolute text-[11.5px] font-semibold tabular-nums">
            {done}/{total}
          </span>
        </div>
      </div>

      {data && (
        <div className="flex items-end gap-1.5 px-1 pb-1" aria-label="Routine progress, last 7 days">
          {data.week.map((d) => {
            const v = d.total ? d.done / d.total : 0;
            const isToday = d.date === today;
            return (
              <button
                key={d.date}
                onClick={() => openCalendar(d.date)}
                aria-label={`${parseISODate(d.date).toLocaleDateString(undefined, { weekday: "long" })}: ${d.done} of ${d.total} routines done. Open in Calendar`}
                title={`${d.done}/${d.total} done · open in Calendar`}
                className="group flex flex-1 flex-col items-center gap-1"
              >
                <div className="flex h-7 w-full items-end overflow-hidden rounded-md bg-surface transition-colors group-hover:bg-surface-3">
                  <div className={cn("w-full rounded-md transition-[height] duration-500", isToday ? "bg-accent" : "bg-accent/45")} style={{ height: `${Math.max(v * 100, d.total ? 8 : 0)}%` }} />
                </div>
                <span className={cn("text-[10px] font-medium", isToday ? "text-fg" : "text-faint")}>
                  {parseISODate(d.date).toLocaleDateString(undefined, { weekday: "narrow" })}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {(data?.missed.length ?? 0) > 0 && (
        <>
          <SectionLabel>
            <span className="text-danger">Missed · {data!.missed.length}</span>
          </SectionLabel>
          <MissedList items={data!.missed} />
        </>
      )}

      <SectionLabel right={<ViewAll onClick={() => setRoute("routines")} label="All routines →" />}>Routines</SectionLabel>
      {routines.length === 0 ? (
        <p className="px-1 text-[12.5px] text-faint">Nothing scheduled today.</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {[...routines]
            .sort((a, b) => Number(a.completedToday) - Number(b.completedToday) || (a.reminderTime ?? "99").localeCompare(b.reminderTime ?? "99"))
            .map((r) => (
              <RoutineCard key={r.id} routine={r} compact onToggle={(v) => void toggleRoutine(r, v)} onOpen={() => setRoutine({ open: true, routine: r })} />
            ))}
        </div>
      )}

      <SectionLabel right={<ViewAll onClick={() => setRoute("tasks")} label="All tasks →" />}>Tasks</SectionLabel>
      {tasks.length === 0 ? (
        <p className="px-1 text-[12.5px] text-faint">No tasks due. Enjoy the calm.</p>
      ) : (
        <div className="flex flex-col gap-0.5">
          {[...tasks]
            .sort((a, b) => Number(!!a.completedAt) - Number(!!b.completedAt))
            .map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                listColor={listColor.get(t.listId)?.color}
                showList={listColor.get(t.listId)?.name}
                onToggle={(v) => void toggleTask(t, v)}
                onOpen={() => setTask({ open: true, task: t })}
              />
            ))}
        </div>
      )}

      <SectionLabel
        right={
          <ViewAll onClick={() => setRoute("calendar")} label="Coming up →" />
        }
      >
        Events
      </SectionLabel>
      {(data?.events.length ?? 0) === 0 ? (
        <p className="px-1 text-[12.5px] text-faint">No events today.</p>
      ) : (
        <EventList items={data!.events} onOpen={(r) => setReminder({ open: true, reminder: r })} />
      )}

      <TaskEditor open={task.open} task={task.task} lists={lists.data ?? []} defaultDueDate={today} onClose={() => setTask({ open: false, task: null })} />
      <RoutineEditor open={routine.open} routine={routine.routine} onClose={() => setRoutine({ open: false, routine: null })} />
      <EventEditor open={reminder.open} reminder={reminder.reminder} onClose={() => setReminder({ open: false, reminder: null })} />
    </div>
  );
}
