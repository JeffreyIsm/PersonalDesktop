import { useState } from "react";
import { Plus, Repeat } from "lucide-react";
import { routinesApi } from "./api";
import { RoutineCard } from "./RoutineCard";
import { RoutineEditor } from "./RoutineEditor";
import { errorMessage } from "@/shared/api/ipc";
import { useQuery } from "@/shared/hooks/useQuery";
import { Button, EmptyState, IconButton, ProgressBar, SectionLabel } from "@/shared/ui/primitives";
import { SortableList } from "@/shared/ui/SortableList";
import { toast } from "@/shared/ui/toast";
import type { RoutineView } from "@/shared/types";

export async function toggleRoutine(r: RoutineView, done: boolean, setData?: (fn: (d: RoutineView[] | null) => RoutineView[] | null) => void) {
  setData?.((all) => all?.map((x) => (x.id === r.id ? { ...x, completedToday: done, streak: x.streak + (done ? 1 : -1) } : x)) ?? null);
  await routinesApi.setCompleted(r.id, done).catch((e) => toast.error(errorMessage(e)));
}

export default function RoutinesPage() {
  const { data, setData } = useQuery(routinesApi.all, ["routines"]);
  const [editor, setEditor] = useState<{ open: boolean; routine: RoutineView | null }>({ open: false, routine: null });
  const routines = data ?? [];
  const today = routines.filter((r) => r.enabled && r.scheduledToday);
  const doneToday = today.filter((r) => r.completedToday).length;

  const reorder = async (ids: string[]) => {
    const order = new Map(ids.map((id, i) => [id, i]));
    setData((all) => (all ? [...all].sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)) : all));
    await routinesApi.reorder(ids).catch((e) => toast.error(errorMessage(e)));
  };

  return (
    <div className="flex flex-col gap-2 pt-1">
      <div className="flex items-end justify-between gap-3 px-1">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[20px] font-semibold tracking-tight">Routines</h1>
          <div className="mt-1.5 flex items-center gap-2">
            <ProgressBar value={today.length ? doneToday / today.length : 0} className="max-w-[160px]" />
            <span className="text-[11.5px] text-faint">
              {doneToday}/{today.length} today
            </span>
          </div>
        </div>
        <IconButton label="New routine" onClick={() => setEditor({ open: true, routine: null })}>
          <Plus size={17} />
        </IconButton>
      </div>

      {data && routines.length === 0 && (
        <EmptyState
          icon={<Repeat size={26} />}
          title="No routines yet"
          hint="Routines repeat on a schedule and reset automatically each scheduled day."
          action={<Button variant="primary" size="sm" onClick={() => setEditor({ open: true, routine: null })}>Create a routine</Button>}
        />
      )}

      {routines.length > 0 && <SectionLabel>All routines · drag to reorder</SectionLabel>}
      <SortableList
        items={routines}
        onReorder={reorder}
        gap={6}
        renderItem={(r, h) => (
          <RoutineCard
            routine={r}
            onToggle={(v) => void toggleRoutine(r, v, setData)}
            onOpen={() => setEditor({ open: true, routine: r })}
            handle={h.onPointerDown}
            dragging={h.dragging}
          />
        )}
      />
      <RoutineEditor open={editor.open} routine={editor.routine} onClose={() => setEditor({ open: false, routine: null })} />
    </div>
  );
}
