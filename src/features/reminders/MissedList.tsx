import { AlarmClockOff, ArrowUpRight, Check, X } from "lucide-react";
import { remindersApi } from "./api";
import { useUi } from "@/app/uiStore";
import { errorMessage } from "@/shared/api/ipc";
import { IconButton } from "@/shared/ui/primitives";
import { toast } from "@/shared/ui/toast";
import { dateTimeLabel } from "@/shared/lib/dates";
import { routinesApi } from "@/features/routines/api";
import { tasksApi } from "@/features/tasks/api";
import type { MissedAlert } from "@/shared/types";

const KIND = { task: "Task", routine: "Routine", reminder: "Event" } as const;
const ROUTE = { task: "tasks", routine: "routines", reminder: "events" } as const;

/** Reminders the user missed, shown in red at the top of Daily until handled. */
export function MissedList({ items }: { items: MissedAlert[] }) {
  const setRoute = useUi((s) => s.setRoute);
  const run = (p: Promise<unknown>) => p.catch((e) => toast.error(errorMessage(e)));

  return (
    <div className="flex flex-col gap-1">
      {items.map((m) => (
        <div key={m.key} className="flex items-center gap-2.5 rounded-xl border border-danger/30 bg-danger/10 px-2.5 py-2 animate-fade-up">
          <AlarmClockOff size={15} className="shrink-0 text-danger" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-medium">{m.title}</p>
            <p className="truncate text-[11.5px] text-danger/90">
              {KIND[m.source]} · {dateTimeLabel(m.dueAt)} · {m.reason}
            </p>
          </div>
          {m.source !== "reminder" && (
            <IconButton
              label="Mark done"
              size="sm"
              onClick={() => run(m.source === "task" ? tasksApi.setCompleted(m.sourceId, true) : routinesApi.setCompleted(m.sourceId, true))}
            >
              <Check size={13} />
            </IconButton>
          )}
          <IconButton label="Open" size="sm" onClick={() => setRoute(ROUTE[m.source])}>
            <ArrowUpRight size={13} />
          </IconButton>
          <IconButton label="Clear" size="sm" onClick={() => run(remindersApi.dismissMissed(m.key))}>
            <X size={13} />
          </IconButton>
        </div>
      ))}
    </div>
  );
}
