import type { PointerEvent as ReactPointerEvent } from "react";
import { BellRing, Flame, GripVertical } from "lucide-react";
import { nextLabel, scheduleLabel } from "./schedule";
import { CheckCircle } from "@/shared/ui/primitives";
import { NamedIcon } from "@/shared/ui/NamedIcon";
import { cn } from "@/shared/lib/cn";
import { timeLabel } from "@/shared/lib/dates";
import type { RoutineView } from "@/shared/types";

export function RoutineCard({
  routine: r,
  onToggle,
  onOpen,
  handle,
  dragging,
  compact,
}: {
  routine: RoutineView;
  onToggle: (done: boolean) => void;
  onOpen: () => void;
  handle?: (e: ReactPointerEvent) => void;
  dragging?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      onClick={onOpen}
      className={cn(
        "group flex cursor-pointer items-center gap-3 rounded-xl border px-2.5 py-2 transition-[background-color,border-color,opacity] duration-150",
        r.completedToday ? "border-transparent bg-surface" : "border-line bg-surface hover:bg-surface-2",
        !r.enabled && "opacity-50",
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
          className="-ml-1 -mr-1.5 cursor-grab text-faint opacity-0 transition-opacity group-hover:opacity-100 active:cursor-grabbing"
        >
          <GripVertical size={14} />
        </span>
      )}
      <span
        className="flex size-8 shrink-0 items-center justify-center rounded-lg transition-transform duration-300"
        style={{ background: `${r.color}24`, color: r.color }}
      >
        <NamedIcon name={r.icon} size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-[13.5px] font-medium", r.completedToday && "text-muted")}>{r.title}</p>
        <div className="mt-0.5 flex items-center gap-2 text-[11.5px] text-faint">
          {!compact && <span>{scheduleLabel(r.schedule)}</span>}
          {r.reminderTime && (
            <span className="inline-flex items-center gap-0.5">
              <BellRing size={10} /> {timeLabel(r.reminderTime)}
            </span>
          )}
          {!r.scheduledToday && <span>{nextLabel(r.nextDate)}</span>}
        </div>
      </div>
      {r.streak > 1 && (
        <span className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-accent" title={`${r.streak} in a row`}>
          <Flame size={12} />
          {r.streak}
        </span>
      )}
      {(r.scheduledToday || r.completedToday) && r.enabled && (
        <CheckCircle checked={r.completedToday} onChange={onToggle} color={r.color} label={r.completedToday ? "Undo" : "Mark done today"} />
      )}
    </div>
  );
}
