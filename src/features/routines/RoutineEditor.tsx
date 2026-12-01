import { useEffect, useState } from "react";
import { Flame, Trash2 } from "lucide-react";
import { routinesApi, toInput } from "./api";
import { errorMessage } from "@/shared/api/ipc";
import { Button, Field, Input, Segmented, Textarea, Toggle } from "@/shared/ui/primitives";
import { Sheet } from "@/shared/ui/Sheet";
import { COLORS, ICONS, NamedIcon } from "@/shared/ui/NamedIcon";
import { toast } from "@/shared/ui/toast";
import { cn } from "@/shared/lib/cn";
import { WEEKDAYS_SHORT, todayISO } from "@/shared/lib/dates";
import type { HistoryDay, RoutineInput, RoutineView, Schedule } from "@/shared/types";

type Kind = Schedule["kind"];

const defaultSchedule = (kind: Kind): Schedule => {
  switch (kind) {
    case "daily":
      return { kind };
    case "weekly":
      return { kind, weekday: ((new Date().getDay() + 6) % 7) + 1 };
    case "weekdays":
      return { kind, days: [1, 2, 3, 4, 5] };
    case "interval":
      return { kind, everyDays: 2, startDate: todayISO() };
    case "monthly":
      return { kind, day: new Date().getDate() };
  }
};

export function RoutineEditor({ open, onClose, routine }: { open: boolean; onClose: () => void; routine: RoutineView | null }) {
  const blank: RoutineInput = {
    title: "",
    description: "",
    icon: "repeat",
    color: COLORS[6]!,
    schedule: { kind: "daily" },
    reminderTime: null,
    enabled: true,
    mascotMessage: null,
  };
  const [form, setForm] = useState<RoutineInput>(blank);
  const [history, setHistory] = useState<HistoryDay[]>([]);

  useEffect(() => {
    if (!open) return;
    setForm(routine ? toInput(routine) : blank);
    setHistory([]);
    if (routine) routinesApi.history(routine.id, 35).then(setHistory).catch(() => {});

  }, [open, routine]);

  const set = <K extends keyof RoutineInput>(k: K, v: RoutineInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    try {
      const input = { ...form, mascotMessage: form.mascotMessage?.trim() || null };
      if (routine) await routinesApi.update(routine.id, input);
      else await routinesApi.create(input);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const remove = async () => {
    if (!routine) return;
    await routinesApi.remove(routine.id).catch((e) => toast.error(errorMessage(e)));
    onClose();
  };

  const s = form.schedule;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={routine ? "Edit routine" : "New routine"}
      footer={
        <>
          {routine && (
            <Button variant="danger" size="sm" className="mr-auto" icon={<Trash2 size={13} />} onClick={remove}>
              Delete
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" disabled={!form.title.trim()} onClick={save}>
            {routine ? "Save" : "Create"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        <div className="flex items-center gap-2">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl" style={{ background: `${form.color}22`, color: form.color }}>
            <NamedIcon name={form.icon} size={18} />
          </span>
          <Input autoFocus placeholder="e.g. LeetCode" value={form.title} onChange={(e) => set("title", e.target.value)} className="h-10 text-[15px]" />
        </div>

        {routine && history.length > 0 && (
          <div className="rounded-xl border border-line bg-surface p-3">
            <div className="mb-2 flex items-center justify-between text-[12px]">
              <span className="inline-flex items-center gap-1 font-medium">
                <Flame size={13} className="text-accent" /> {routine.streak} streak
              </span>
              <span className="text-faint">{Math.round(routine.completionRate * 100)}% last 30 days</span>
            </div>
            <div className="grid grid-cols-[repeat(35,minmax(0,1fr))] gap-[3px]">
              {history.map((d) => (
                <div
                  key={d.date}
                  title={`${d.date}${d.completed ? " · done" : d.scheduled ? " · missed" : ""}`}
                  className={cn("aspect-square rounded-[3px]", !d.scheduled && !d.completed && "bg-surface-2", d.scheduled && !d.completed && "bg-surface-3")}
                  style={d.completed ? { background: form.color } : undefined}
                />
              ))}
            </div>
          </div>
        )}

        <Field label="Repeats">
          <Segmented<Kind>
            value={s.kind}
            onChange={(k) => set("schedule", defaultSchedule(k))}
            options={[
              { value: "daily", label: "Daily" },
              { value: "weekly", label: "Weekly" },
              { value: "weekdays", label: "Days" },
              { value: "interval", label: "Every N" },
              { value: "monthly", label: "Monthly" },
            ]}
          />
        </Field>
        {(s.kind === "weekly" || s.kind === "weekdays") && (
          <div className="flex gap-1">
            {WEEKDAYS_SHORT.map((label, i) => {
              const day = i + 1;
              const on = s.kind === "weekly" ? s.weekday === day : s.days.includes(day);
              return (
                <button
                  key={label}
                  onClick={() => {
                    if (s.kind === "weekly") set("schedule", { kind: "weekly", weekday: day });
                    else {
                      const days = on ? s.days.filter((d) => d !== day) : [...s.days, day];
                      if (days.length) set("schedule", { kind: "weekdays", days });
                    }
                  }}
                  className={cn("h-8 flex-1 rounded-lg text-[12px] font-medium transition-colors", on ? "text-accent-fg" : "bg-surface text-muted hover:bg-surface-2")}
                  style={on ? { background: form.color } : undefined}
                >
                  {label.slice(0, 2)}
                </button>
              );
            })}
          </div>
        )}
        {s.kind === "interval" && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Every (days)">
              <Input type="number" min={1} max={365} value={s.everyDays} onChange={(e) => set("schedule", { ...s, everyDays: Math.max(1, Math.min(365, Number(e.target.value) || 1)) })} />
            </Field>
            <Field label="Starting">
              <Input type="date" value={s.startDate} onChange={(e) => e.target.value && set("schedule", { ...s, startDate: e.target.value })} />
            </Field>
          </div>
        )}
        {s.kind === "monthly" && (
          <Field label="Day of month" hint="Days past the month's end fall on its last day.">
            <Input type="number" min={1} max={31} value={s.day} onChange={(e) => set("schedule", { ...s, day: Math.max(1, Math.min(31, Number(e.target.value) || 1)) })} />
          </Field>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Reminder time">
            <Input type="time" value={form.reminderTime ?? ""} onChange={(e) => set("reminderTime", e.target.value || null)} />
          </Field>
          <Field label="Enabled">
            <div className="flex h-8 items-center">
              <Toggle checked={form.enabled} onChange={(v) => set("enabled", v)} label="Enabled" />
            </div>
          </Field>
        </div>
        <Field label="Mascot says" hint="Shown in your mascot's speech bubble when the reminder fires.">
          <Input placeholder={`Time for ${form.title || "this"}!`} value={form.mascotMessage ?? ""} onChange={(e) => set("mascotMessage", e.target.value)} />
        </Field>
        <Field label="Color">
          <div className="flex flex-wrap gap-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                aria-label={c}
                onClick={() => set("color", c)}
                className={cn("size-6 rounded-full", form.color === c && "ring-2 ring-fg ring-offset-2 ring-offset-popover")}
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
                onClick={() => set("icon", name)}
                className={cn("flex size-8 items-center justify-center rounded-lg", form.icon === name ? "bg-surface-3" : "text-muted hover:bg-surface-2")}
                style={form.icon === name ? { color: form.color } : undefined}
              >
                <NamedIcon name={name} size={15} />
              </button>
            ))}
          </div>
        </Field>
        <Field label="Notes">
          <Textarea rows={2} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Optional" />
        </Field>
      </div>
    </Sheet>
  );
}
