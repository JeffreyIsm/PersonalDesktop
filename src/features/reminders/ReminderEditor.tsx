import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { remindersApi } from "./api";
import { errorMessage } from "@/shared/api/ipc";
import { Button, Field, Input, Segmented, Textarea } from "@/shared/ui/primitives";
import { Sheet } from "@/shared/ui/Sheet";
import { toast } from "@/shared/ui/toast";
import { useSettingsStore } from "@/features/settings/store";
import { cn } from "@/shared/lib/cn";
import { fromLocalInput, offsetLabel, toLocalInput } from "@/shared/lib/dates";
import type { Reminder, ReminderInput, ReminderKind } from "@/shared/types";

const OFFSET_CHOICES = [0, 5, 10, 15, 30, 60, 1440];

function defaultStart(): string {
  const d = new Date(Date.now() + 60 * 60_000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  return d.toISOString();
}

export function ReminderEditor({ open, onClose, reminder }: { open: boolean; onClose: () => void; reminder: Reminder | null }) {
  const defaultOffsets = useSettingsStore((s) => s.settings?.defaultEventOffsets ?? [5]);
  const updateSettings = useSettingsStore((s) => s.update);
  const [form, setForm] = useState<ReminderInput>({ title: "", notes: "", kind: "event", startsAt: defaultStart(), offsets: [5] });

  useEffect(() => {
    if (!open) return;
    setForm(
      reminder
        ? { title: reminder.title, notes: reminder.notes, kind: reminder.kind, startsAt: reminder.startsAt, offsets: reminder.offsets }
        : { title: "", notes: "", kind: "event", startsAt: defaultStart(), offsets: defaultOffsets.length ? defaultOffsets : [0] },
    );

  }, [open, reminder]);

  const toggleOffset = (o: number) => {
    const has = form.offsets.includes(o);
    const next = has ? form.offsets.filter((x) => x !== o) : [...form.offsets, o];
    setForm({ ...form, offsets: next.length ? next : [0] });
  };

  const save = async () => {
    try {
      if (reminder) await remindersApi.update(reminder.id, form);
      else await remindersApi.create(form);
      // Remember this alert choice for the next new event.
      if (form.offsets.join() !== defaultOffsets.join()) void updateSettings((s) => ({ ...s, defaultEventOffsets: form.offsets })).catch(() => {});
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const remove = async () => {
    if (!reminder) return;
    await remindersApi.remove(reminder.id).catch((e) => toast.error(errorMessage(e)));
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={reminder ? "Edit reminder" : "New reminder or event"}
      footer={
        <>
          {reminder && (
            <Button variant="danger" size="sm" className="mr-auto" icon={<Trash2 size={13} />} onClick={remove}>
              Delete
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" disabled={!form.title.trim()} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        <Segmented<ReminderKind>
          value={form.kind}
          onChange={(kind) => setForm({ ...form, kind })}
          options={[
            { value: "event", label: "Event" },
            { value: "reminder", label: "Reminder" },
          ]}
          className="self-start"
        />
        <Input autoFocus placeholder={form.kind === "event" ? "e.g. Team meeting" : "e.g. Call mom"} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="h-10 text-[15px]" />
        <Field label={form.kind === "event" ? "Starts" : "When"}>
          <Input
            type="datetime-local"
            value={toLocalInput(form.startsAt)}
            onChange={(e) => e.target.value && setForm({ ...form, startsAt: fromLocalInput(e.target.value) })}
          />
        </Field>
        <Field label="Alert me" hint="Pick one or more. Your mascot shows up for each.">
          <div className="flex flex-wrap gap-1.5">
            {OFFSET_CHOICES.map((o) => (
              <button
                key={o}
                onClick={() => toggleOffset(o)}
                className={cn(
                  "h-7 rounded-lg px-2.5 text-[12px] font-medium transition-colors",
                  form.offsets.includes(o) ? "bg-accent text-accent-fg" : "bg-surface text-muted hover:bg-surface-2",
                )}
              >
                {offsetLabel(o)}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Notes">
          <Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </Field>
      </div>
    </Sheet>
  );
}
