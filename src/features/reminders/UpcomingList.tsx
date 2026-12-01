import { BellOff, CalendarClock, Bell } from "lucide-react";
import { remindersApi } from "./api";
import { errorMessage } from "@/shared/api/ipc";
import { IconButton } from "@/shared/ui/primitives";
import { toast } from "@/shared/ui/toast";
import { dateTimeLabel, relativeFromNow } from "@/shared/lib/dates";
import { cn } from "@/shared/lib/cn";
import type { Reminder } from "@/shared/types";

export function UpcomingList({ items, onOpen }: { items: Reminder[]; onOpen: (r: Reminder) => void }) {
  return (
    <div className="flex flex-col gap-0.5">
      {items.map((r) => {
        const past = new Date(r.startsAt).getTime() < Date.now();
        const Icon = r.kind === "event" ? CalendarClock : Bell;
        return (
          <div key={r.id} onClick={() => onOpen(r)} className="group flex items-center gap-2.5 rounded-xl px-2.5 py-2 hover:bg-surface-2">
            <Icon size={15} className={cn("shrink-0", past ? "text-faint" : "text-accent")} />
            <div className="min-w-0 flex-1">
              <p className={cn("truncate text-[13.5px]", past && "text-muted")}>{r.title}</p>
              <p className="text-[11.5px] text-faint">{dateTimeLabel(r.startsAt)}</p>
            </div>
            <span className={cn("text-[11.5px] font-medium tabular-nums", past ? "text-faint" : "text-muted")}>{relativeFromNow(r.startsAt)}</span>
            <IconButton
              label="Dismiss"
              size="sm"
              className="opacity-0 group-hover:opacity-100"
              onClick={(e) => {
                e.stopPropagation();
                remindersApi.setDismissed(r.id, true).catch((err) => toast.error(errorMessage(err)));
              }}
            >
              <BellOff size={12} />
            </IconButton>
          </div>
        );
      })}
    </div>
  );
}
