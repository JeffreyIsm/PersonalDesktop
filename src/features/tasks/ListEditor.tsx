import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { tasksApi, type ListInput } from "./api";
import { errorMessage } from "@/shared/api/ipc";
import { Button, Field, Input } from "@/shared/ui/primitives";
import { Sheet } from "@/shared/ui/Sheet";
import { COLORS, ICONS, NamedIcon } from "@/shared/ui/NamedIcon";
import { toast } from "@/shared/ui/toast";
import { cn } from "@/shared/lib/cn";
import type { TaskList } from "@/shared/types";

export function ListEditor({ open, onClose, list, onCreated }: { open: boolean; onClose: () => void; list: TaskList | null; onCreated?: (l: TaskList) => void }) {
  const [form, setForm] = useState<ListInput>({ name: "", color: COLORS[0]!, icon: "list" });

  useEffect(() => {
    if (open) setForm(list ? { name: list.name, color: list.color, icon: list.icon } : { name: "", color: COLORS[6]!, icon: "list" });
  }, [open, list]);

  const save = async () => {
    try {
      if (list) await tasksApi.updateList(list.id, form);
      else onCreated?.(await tasksApi.createList(form));
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const remove = async () => {
    if (!list) return;
    try {
      await tasksApi.deleteList(list.id);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={list ? "Edit list" : "New list"}
      footer={
        <>
          {list && (
            <Button variant="danger" size="sm" className="mr-auto" icon={<Trash2 size={13} />} onClick={remove}>
              Delete list
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" disabled={!form.name.trim()} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        <Field label="Name">
          <Input autoFocus value={form.name} placeholder="e.g. Side project" onChange={(e) => setForm({ ...form, name: e.target.value })} onKeyDown={(e) => e.key === "Enter" && void save()} />
        </Field>
        <Field label="Color">
          <div className="flex flex-wrap gap-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                aria-label={c}
                onClick={() => setForm({ ...form, color: c })}
                className={cn("size-6 rounded-full transition-transform", form.color === c && "ring-2 ring-fg ring-offset-2 ring-offset-popover scale-95")}
                style={{ background: c }}
              />
            ))}
          </div>
        </Field>
        <Field label="Icon">
          <div className="flex flex-wrap gap-1">
            {Object.keys(ICONS).map((name) => (
              <button
                key={name}
                aria-label={name}
                onClick={() => setForm({ ...form, icon: name })}
                className={cn("flex size-8 items-center justify-center rounded-lg transition-colors", form.icon === name ? "bg-surface-3 text-fg" : "text-muted hover:bg-surface-2")}
                style={form.icon === name ? { color: form.color } : undefined}
              >
                <NamedIcon name={name} size={15} />
              </button>
            ))}
          </div>
        </Field>
      </div>
    </Sheet>
  );
}
