import { useEffect, useMemo, useState } from "react";
import { ChevronRight, ListPlus, Pencil, Plus } from "lucide-react";
import { tasksApi } from "./api";
import { TaskRow } from "./TaskRow";
import { TaskEditor } from "./TaskEditor";
import { ListEditor } from "./ListEditor";
import { useUi } from "@/app/uiStore";
import { errorMessage } from "@/shared/api/ipc";
import { useQuery } from "@/shared/hooks/useQuery";
import { EmptyState, IconButton, ProgressBar } from "@/shared/ui/primitives";
import { NamedIcon } from "@/shared/ui/NamedIcon";
import { SortableList } from "@/shared/ui/SortableList";
import { toast } from "@/shared/ui/toast";
import { cn } from "@/shared/lib/cn";
import type { Task, TaskList } from "@/shared/types";

export default function TasksPage() {
  const lists = useQuery(tasksApi.lists, ["tasks"]);
  const tasks = useQuery(tasksApi.all, ["tasks"]);
  const quickAddNonce = useUi((s) => s.quickAddNonce);
  const [listId, setListId] = useState<string | null>(() => localStorage.getItem("tickbit.list"));
  const [editing, setEditing] = useState<Task | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [listEditor, setListEditor] = useState<{ open: boolean; list: TaskList | null }>({ open: false, list: null });
  const [showDone, setShowDone] = useState(false);
  const [quick, setQuick] = useState("");

  const allLists = lists.data ?? [];
  const current = allLists.find((l) => l.id === listId) ?? allLists[0];

  useEffect(() => {
    if (current) localStorage.setItem("tickbit.list", current.id);
  }, [current]);

  useEffect(() => {
    if (quickAddNonce > 0) {
      setEditing(null);
      setEditorOpen(true);
    }
  }, [quickAddNonce]);

  const inList = useMemo(() => (tasks.data ?? []).filter((t) => t.listId === current?.id), [tasks.data, current]);
  const open = inList.filter((t) => !t.completedAt);
  const done = inList.filter((t) => t.completedAt).sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of tasks.data ?? []) if (!t.completedAt) m.set(t.listId, (m.get(t.listId) ?? 0) + 1);
    return m;
  }, [tasks.data]);

  const toggle = async (t: Task, value: boolean) => {
    tasks.setData((all) => all?.map((x) => (x.id === t.id ? { ...x, completedAt: value ? new Date().toISOString() : null } : x)) ?? null);
    await tasksApi.setCompleted(t.id, value).catch((e) => toast.error(errorMessage(e)));
  };

  const addQuick = async () => {
    const title = quick.trim();
    if (!title || !current) return;
    setQuick("");
    await tasksApi
      .create({ listId: current.id, title, notes: "", priority: 0, dueDate: null, dueTime: null, remindOffsetMinutes: null, checklist: [] })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const reorder = async (ids: string[]) => {
    if (!current) return;
    const order = new Map(ids.map((id, i) => [id, i]));
    tasks.setData((all) => all?.map((t) => (order.has(t.id) ? { ...t, sortOrder: order.get(t.id)! } : t)).sort((a, b) => a.sortOrder - b.sortOrder) ?? null);
    await tasksApi.reorder(current.id, ids).catch((e) => toast.error(errorMessage(e)));
  };

  return (
    <div className="flex flex-col gap-3 pt-1">
      {/* list switcher */}
      <div className="-mx-1 flex items-center gap-1 overflow-x-auto px-1 pb-0.5">
        {allLists.map((l) => {
          const on = l.id === current?.id;
          return (
            <button
              key={l.id}
              onClick={() => setListId(l.id)}
              onDoubleClick={() => setListEditor({ open: true, list: l })}
              className={cn(
                "flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium transition-colors",
                on ? "bg-surface-3 text-fg" : "text-muted hover:bg-surface-2 hover:text-fg",
              )}
            >
              <span style={{ color: l.color }}>
                <NamedIcon name={l.icon} size={13} />
              </span>
              {l.name}
              {(counts.get(l.id) ?? 0) > 0 && <span className="text-[11px] text-faint">{counts.get(l.id)}</span>}
            </button>
          );
        })}
        <IconButton label="New list" size="sm" onClick={() => setListEditor({ open: true, list: null })}>
          <ListPlus size={14} />
        </IconButton>
      </div>

      {current && (
        <div className="flex items-end justify-between gap-3 px-1">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <h1 className="truncate font-display text-[20px] font-semibold tracking-tight">{current.name}</h1>
              <IconButton label="Edit list" size="sm" onClick={() => setListEditor({ open: true, list: current })}>
                <Pencil size={12} />
              </IconButton>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <ProgressBar value={inList.length ? done.length / inList.length : 0} color={current.color} className="max-w-[160px]" />
              <span className="text-[11.5px] text-faint">
                {done.length}/{inList.length} done
              </span>
            </div>
          </div>
          <IconButton label="New task (Ctrl+N)" onClick={() => { setEditing(null); setEditorOpen(true); }}>
            <Plus size={17} />
          </IconButton>
        </div>
      )}

      <div className="flex items-center gap-2 rounded-xl border border-dashed border-line px-3 transition-colors focus-within:border-accent/50 focus-within:bg-surface">
        <Plus size={14} className="text-faint" />
        <input
          value={quick}
          onChange={(e) => setQuick(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void addQuick()}
          placeholder={current ? `Add to ${current.name}…` : "Add a task…"}
          className="h-9 flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint"
        />
      </div>

      {open.length === 0 && done.length === 0 && tasks.data && (
        <EmptyState title="Nothing here yet" hint="Type above and press Enter, or press Ctrl+N for the full editor." />
      )}

      <SortableList
        items={open}
        onReorder={reorder}
        gap={2}
        renderItem={(t, h) => (
          <TaskRow
            task={t}
            listColor={current?.color}
            onToggle={(v) => void toggle(t, v)}
            onOpen={() => { setEditing(t); setEditorOpen(true); }}
            handle={h.onPointerDown}
            dragging={h.dragging}
          />
        )}
      />

      {done.length > 0 && (
        <div>
          <button
            onClick={() => setShowDone((v) => !v)}
            className="flex items-center gap-1 px-1 py-1 text-[12px] font-medium text-faint hover:text-muted"
          >
            <ChevronRight size={13} className={cn("transition-transform duration-200", showDone && "rotate-90")} />
            Completed · {done.length}
          </button>
          {showDone && (
            <div className="flex flex-col gap-0.5 animate-fade-up">
              {done.map((t) => (
                <TaskRow key={t.id} task={t} listColor={current?.color} onToggle={(v) => void toggle(t, v)} onOpen={() => { setEditing(t); setEditorOpen(true); }} />
              ))}
            </div>
          )}
        </div>
      )}

      <TaskEditor open={editorOpen} onClose={() => setEditorOpen(false)} task={editing} lists={allLists} defaultListId={current?.id} />
      <ListEditor
        open={listEditor.open}
        list={listEditor.list}
        onClose={() => setListEditor({ open: false, list: null })}
        onCreated={(l) => setListId(l.id)}
      />
    </div>
  );
}
