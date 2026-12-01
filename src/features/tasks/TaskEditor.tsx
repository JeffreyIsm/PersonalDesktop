import { useEffect, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { tasksApi, toInput } from "./api";
import { PRIORITY_COLORS, PRIORITY_LABELS } from "./TaskRow";
import { errorMessage } from "@/shared/api/ipc";
import { Button, CheckCircle, Field, IconButton, Input, Segmented, Select, Textarea } from "@/shared/ui/primitives";
import { Sheet } from "@/shared/ui/Sheet";
import { toast } from "@/shared/ui/toast";
import { offsetLabel } from "@/shared/lib/dates";
import type { Priority, Task, TaskInput, TaskList } from "@/shared/types";

const OFFSETS = [0, 5, 10, 15, 30, 60, 120, 1440];

export function TaskEditor({
  open,
  onClose,
  task,
  lists,
  defaultListId,
  defaultDueDate,
}: {
  open: boolean;
  onClose: () => void;
  task: Task | null;
  lists: TaskList[];
  defaultListId?: string;
  defaultDueDate?: string | null;
}) {
  const blank = (): TaskInput => ({
    listId: defaultListId ?? lists[0]?.id ?? "",
    title: "",
    notes: "",
    priority: 0,
    dueDate: defaultDueDate ?? null,
    dueTime: null,
    remindOffsetMinutes: null,
    checklist: [],
  });
  const [form, setForm] = useState<TaskInput>(blank);
  const [newItem, setNewItem] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(task ? toInput(task) : blank());
      setNewItem("");
    }

  }, [open, task]);

  const set = <K extends keyof TaskInput>(k: K, v: TaskInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!form.title.trim()) return;
    setSaving(true);
    try {
      const input = { ...form, remindOffsetMinutes: form.dueTime ? form.remindOffsetMinutes : null };
      if (task) await tasksApi.update(task.id, input);
      else await tasksApi.create(input);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!task) return;
    await tasksApi.remove(task.id).catch((e) => toast.error(errorMessage(e)));
    onClose();
  };

  const addItem = () => {
    const text = newItem.trim();
    if (!text) return;
    set("checklist", [...form.checklist, { id: crypto.randomUUID(), text, done: false }]);
    setNewItem("");
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={task ? "Edit task" : "New task"}
      footer={
        <>
          {task && (
            <Button variant="danger" size="sm" icon={<Trash2 size={13} />} onClick={remove} className="mr-auto">
              Delete
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" disabled={!form.title.trim() || saving} onClick={save}>
            {task ? "Save" : "Add task"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Input
          autoFocus
          placeholder="What needs doing?"
          value={form.title}
          onChange={(e) => set("title", e.target.value)}
          className="h-10 text-[15px]"
        />
        <div className="grid grid-cols-2 gap-3">
          <Field label="List">
            <Select value={form.listId} onChange={(e) => set("listId", e.target.value)}>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority">
            <Segmented<Priority>
              value={form.priority}
              onChange={(v) => set("priority", v)}
              options={([0, 1, 2, 3] as Priority[]).map((p) => ({
                value: p,
                title: PRIORITY_LABELS[p],
                label: p === 0 ? "–" : <span className="inline-block size-2 rounded-full" style={{ background: PRIORITY_COLORS[p] }} />,
              }))}
            />
          </Field>
          <Field label="Due date">
            <Input type="date" value={form.dueDate ?? ""} onChange={(e) => set("dueDate", e.target.value || null)} />
          </Field>
          <Field label="Time">
            <Input
              type="time"
              value={form.dueTime ?? ""}
              disabled={!form.dueDate}
              onChange={(e) => {
                const v = e.target.value || null;
                setForm((f) => ({ ...f, dueTime: v, remindOffsetMinutes: v ? (f.remindOffsetMinutes ?? 0) : null }));
              }}
            />
          </Field>
        </div>
        {form.dueTime && (
          <Field label="Remind me">
            <Select
              value={form.remindOffsetMinutes ?? "none"}
              onChange={(e) => set("remindOffsetMinutes", e.target.value === "none" ? null : Number(e.target.value))}
            >
              <option value="none">No reminder</option>
              {OFFSETS.map((o) => (
                <option key={o} value={o}>
                  {offsetLabel(o)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label={`Checklist${form.checklist.length ? ` · ${form.checklist.filter((c) => c.done).length}/${form.checklist.length}` : ""}`}>
          <div className="flex flex-col gap-1">
            {form.checklist.map((item) => (
              <div key={item.id} className="group flex items-center gap-2 rounded-lg px-1 py-0.5 hover:bg-surface">
                <CheckCircle
                  checked={item.done}
                  label="Toggle item"
                  onChange={(v) => set("checklist", form.checklist.map((c) => (c.id === item.id ? { ...c, done: v } : c)))}
                />
                <input
                  value={item.text}
                  onChange={(e) => set("checklist", form.checklist.map((c) => (c.id === item.id ? { ...c, text: e.target.value } : c)))}
                  className="flex-1 bg-transparent text-[13px] outline-none"
                />
                <IconButton
                  label="Remove item"
                  size="sm"
                  className="opacity-0 group-hover:opacity-100"
                  onClick={() => set("checklist", form.checklist.filter((c) => c.id !== item.id))}
                >
                  <X size={12} />
                </IconButton>
              </div>
            ))}
            <div className="flex items-center gap-2">
              <Input
                placeholder="Add a step"
                value={newItem}
                onChange={(e) => setNewItem(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addItem();
                  }
                }}
              />
              <IconButton label="Add step" onClick={addItem}>
                <Plus size={15} />
              </IconButton>
            </div>
          </div>
        </Field>
        <Field label="Notes">
          <Textarea rows={3} placeholder="Details, links, context…" value={form.notes} onChange={(e) => set("notes", e.target.value)} />
        </Field>
      </form>
    </Sheet>
  );
}
