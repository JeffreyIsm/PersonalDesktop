import { useMemo, useState } from "react";
import { CalendarClock, ChevronRight, Plus } from "lucide-react";
import { remindersApi } from "./api";
import { EventEditor } from "./EventEditor";
import { EventList } from "./EventList";
import { useQuery } from "@/shared/hooks/useQuery";
import { Button, EmptyState, IconButton, SectionLabel } from "@/shared/ui/primitives";
import { cn } from "@/shared/lib/cn";
import { dateLabel, toISODate } from "@/shared/lib/dates";
import type { Reminder } from "@/shared/types";

/** Events: things you attend at a specific time (meetings, classes, appointments). */
export default function EventsPage() {
  const { data } = useQuery(remindersApi.all, ["reminders"]);
  const [editor, setEditor] = useState<{ open: boolean; reminder: Reminder | null }>({ open: false, reminder: null });
  const [showPast, setShowPast] = useState(false);

  const { groups, past } = useMemo(() => {
    const now = Date.now();
    const upcoming = (data ?? []).filter((r) => !r.dismissed && new Date(r.startsAt).getTime() >= now);
    const past = (data ?? []).filter((r) => r.dismissed || new Date(r.startsAt).getTime() < now);
    const groups = new Map<string, Reminder[]>();
    for (const r of upcoming) {
      const day = toISODate(new Date(r.startsAt));
      groups.set(day, [...(groups.get(day) ?? []), r]);
    }
    return { groups: [...groups.entries()], past };
  }, [data]);

  const open = (reminder: Reminder | null) => setEditor({ open: true, reminder });

  return (
    <div className="flex flex-col pt-1">
      <div className="flex items-end justify-between gap-3 px-1 pb-1">
        <div>
          <h1 className="font-display text-[20px] font-semibold tracking-tight">Events</h1>
          <p className="text-[11.5px] text-faint">Meetings, classes and appointments. Your mascot pops in before each one.</p>
        </div>
        <IconButton label="New event" onClick={() => open(null)}>
          <Plus size={17} />
        </IconButton>
      </div>

      {data && groups.length === 0 && (
        <EmptyState
          icon={<CalendarClock size={26} />}
          title="No events coming up"
          hint="Add a meeting, a class or an appointment. One-off to-dos go in Tasks."
          action={
            <Button variant="primary" size="sm" onClick={() => open(null)}>
              Add one
            </Button>
          }
        />
      )}

      {groups.map(([day, items]) => (
        <div key={day}>
          <SectionLabel>{dateLabel(day)}</SectionLabel>
          <EventList items={items} onOpen={open} />
        </div>
      ))}

      {past.length > 0 && (
        <div className="mt-2">
          <button onClick={() => setShowPast((v) => !v)} className="flex items-center gap-1 px-1 py-1 text-[12px] font-medium text-faint hover:text-muted">
            <ChevronRight size={13} className={cn("transition-transform duration-200", showPast && "rotate-90")} />
            Past & dismissed · {past.length}
          </button>
          {showPast && (
            <div className="opacity-70">
              <EventList items={past} onOpen={open} />
            </div>
          )}
        </div>
      )}

      <EventEditor open={editor.open} reminder={editor.reminder} onClose={() => setEditor({ open: false, reminder: null })} />
    </div>
  );
}
