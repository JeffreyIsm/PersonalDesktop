import type { PointerEvent as ReactPointerEvent } from "react";
import { AlarmClock, GripVertical, ListChecks, StickyNote } from "lucide-react";
import { CheckCircle } from "@/shared/ui/primitives";
import { cn } from "@/shared/lib/cn";
import { dateLabel, dayDiff, timeLabel, todayISO } from "@/shared/lib/dates";
import type { Task } from "@/shared/types";

export const PRIORITY_COLORS = ["", "#7aa2f7", "#e0af68", "#f7768e"] as const;
export const PRIORITY_LABELS = ["None", "Low", "Medium", "High"] as const;

export function TaskRow({
  task,
  listColor,
  onToggle,
  onOpen,
  handle,
  dragging,
  showList,
}: {
  task: Task;
  listColor?: string;
  onToggle: (done: boolean) => void;
  onOpen: () => void;
  handle?: (e: ReactPointerEvent) => void;
  dragging?: boolean;
  showList?: string;
}) {
  const done = !!task.completedAt;
  const today = todayISO();
  const overdue = !done && task.dueDate !== null && dayDiff(task.dueDate, today) < 0;
  const checklistDone = task.checklist.filter((c) => c.done).length;

  return (
    <div
      onClick={onOpen}
      className={cn(
        "group flex cursor-pointer items-start gap-2.5 rounded-xl border border-transparent px-2.5 py-2 transition-[background-color,border-color,box-shadow] duration-150",
        "hover:bg-surface-2",
        dragging && "border-line-strong bg-popover shadow-lg",
      )}
    >
      {handle && (
        <span
          onPointerDown={(e) => {
            e.stopPropagation();
            handle(e);
          }}
          onClick={(e) => e.stopPropagation()}
          className="-ml-1.5 mt-0.5 cursor-grab text-faint opacity-0 transition-opacity group-hover:opacity-100 active:cursor-grabbing"
        >
          <GripVertical size={14} />
        </span>
      )}
      <div className="pt-px">
        <CheckCircle checked={done} onChange={onToggle} color={listColor} label={done ? "Mark as not done" : "Mark as done"} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className={cn("truncate text-[13.5px] leading-snug transition-colors", done ? "text-faint line-through" : "text-fg")}>
            {task.title}
          </p>
          {task.priority > 0 && !done && (
            <span
              className="size-1.5 shrink-0 rounded-full"
              title={`${PRIORITY_LABELS[task.priority]} priority`}
              style={{ background: PRIORITY_COLORS[task.priority] }}
            />
          )}
        </div>
        {(task.dueDate || task.checklist.length > 0 || task.notes || showList) && (
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] text-faint">
            {showList && <span>{showList}</span>}
            {task.dueDate && (
              <span className={cn(overdue && "text-danger")}>
                {dateLabel(task.dueDate, today)}
                {task.dueTime && ` · ${timeLabel(task.dueTime)}`}
              </span>
            )}
            {task.remindOffsetMinutes !== null && !done && <AlarmClock size={11} />}
            {task.checklist.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <ListChecks size={11} />
                {checklistDone}/{task.checklist.length}
              </span>
            )}
            {task.notes && <StickyNote size={11} />}
          </div>
        )}
        {task.checklist.length > 0 && !done && (
          <div className="mt-1.5 h-[3px] w-24 overflow-hidden rounded-full bg-surface-3">
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{ width: `${(checklistDone / task.checklist.length) * 100}%`, background: listColor ?? "var(--accent)" }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
