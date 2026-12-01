import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Play, Plus, Shuffle, Volume2, X, Zap } from "lucide-react";
import { useSettingsStore } from "@/features/settings/store";
import { Card, Row } from "@/features/settings/SettingsPage";
import { errorMessage } from "@/shared/api/ipc";
import { mascotsApi } from "./api";
import { DEFAULT_PICKS, NONE, playSound, soundFor, SOUND_SLOTS, SOUNDS } from "./sound";
import { Button, IconButton, Input, NumberStepper, Select, Toggle } from "@/shared/ui/primitives";
import { AccordionSection, useAccordion } from "@/shared/ui/Accordion";
import { toast } from "@/shared/ui/toast";
import { cn } from "@/shared/lib/cn";
import type { AppSettings, MascotSettings } from "@/shared/types";

function TimeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <Input type="time" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} className="w-[104px]" />;
}

function minutesLabel(m: number): string {
  if (m === 0) return "no wait";
  const h = Math.floor(m / 60);
  const r = m % 60;
  return [h ? `${h} h` : "", r ? `${r} min` : ""].filter(Boolean).join(" ");
}

const say = (line: string) => mascotsApi.preview("random", line).catch((e) => toast.error(errorMessage(e)));

function RandomLines({ lines, onChange }: { lines: string[]; onChange: (lines: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLUListElement>(null);
  const add = () => {
    const t = draft.trim();
    if (!t) return;
    onChange([...lines, t]);
    setDraft("");
    requestAnimationFrame(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }));
  };
  const update = (i: number, value: string) => {
    const v = value.trim();
    if (!v) onChange(lines.filter((_, j) => j !== i));
    else if (v !== lines[i]) onChange(lines.map((l, j) => (j === i ? v : l)));
  };

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex items-start justify-between gap-3 border-b border-line px-3 py-2.5">
        <div className="min-w-0">
          <p className="text-[13px]">Random lines · {lines.length}</p>
          <p className="text-[11.5px] text-faint">Anything goes: reminders, jokes, facts, quotes. One is picked at random each visit.</p>
        </div>
        <Button size="sm" variant="ghost" icon={<Shuffle size={13} />} disabled={!lines.length} onClick={() => say(lines[Math.floor(Math.random() * lines.length)]!)}>
          Try one
        </Button>
      </div>
      <ul ref={listRef} className="max-h-[248px] overflow-y-auto py-1">
        {lines.map((line, i) => (
          <li key={`${i}-${line}`} className="group flex items-center gap-1 px-1.5">
            <span className="w-5 shrink-0 text-right text-[10.5px] tabular-nums text-faint">{i + 1}</span>
            <input
              defaultValue={line}
              maxLength={200}
              onBlur={(e) => update(i, e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              className="h-8 min-w-0 flex-1 rounded-md bg-transparent px-2 text-[13px] outline-none transition-colors hover:bg-surface-2 focus:bg-surface-2"
            />
            <IconButton label="Say it on the desktop" size="sm" className="opacity-0 group-hover:opacity-100 focus:opacity-100" onClick={() => say(line)}>
              <Play size={11} />
            </IconButton>
            <IconButton label="Remove line" size="sm" className="opacity-0 group-hover:opacity-100 focus:opacity-100" onClick={() => onChange(lines.filter((_, j) => j !== i))}>
              <X size={12} />
            </IconButton>
          </li>
        ))}
        {lines.length === 0 && <li className="px-3 py-3 text-[12.5px] text-faint">No lines yet, so your mascot will just say hi.</li>}
      </ul>
      <div className="flex items-center gap-2 border-t border-line p-2">
        <Input
          placeholder="Add a line, e.g. “Time to stretch!”"
          value={draft}
          maxLength={200}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
        />
        <Button size="sm" variant="primary" icon={<Plus size={13} />} disabled={!draft.trim()} onClick={add}>
          Add
        </Button>
      </div>
    </div>
  );
}

function PlacementPreview() {
  const [live, setLive] = useState(false);
  const liveRef = useRef(false);
  liveRef.current = live;
  useEffect(() => () => {
    if (liveRef.current) void mascotsApi.hide();
  }, []);
  const toggle = () => {
    const next = !live;
    setLive(next);
    (next ? mascotsApi.preview("idle", "This is where I'll pop up! Change the settings below and I'll move.", undefined, 10 * 60_000) : mascotsApi.hide()).catch((e) =>
      toast.error(errorMessage(e)),
    );
  };
  return (
    <div className="flex gap-2 px-2.5 py-2.5">
      <button
        onClick={toggle}
        className={cn(
          "flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-[12.5px] font-medium transition-colors",
          live ? "border-accent bg-accent/15 text-accent" : "border-line-strong bg-surface-2 text-fg hover:bg-surface-3",
        )}
      >
        {live ? <EyeOff size={14} /> : <Eye size={14} />}
        {live ? "Stop preview" : "Live preview"}
        {live && <span className="size-1.5 animate-pulse rounded-full bg-accent" />}
      </button>
      <button
        onClick={() => mascotsApi.preview("random", "A real visit stays this long, then I leave on my own.").catch((e) => toast.error(errorMessage(e)))}
        className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface-2 px-3 py-2 text-[12.5px] font-medium hover:bg-surface-3"
      >
        <Zap size={14} /> Test a visit
      </button>
    </div>
  );
}

const CORNER_LABELS: Record<MascotSettings["position"], string> = {
  "bottom-right": "Bottom right",
  "bottom-left": "Bottom left",
  "top-right": "Top right",
  "top-left": "Top left",
  random: "Random corner",
};

export function MascotBehavior() {
  const { settings, update } = useSettingsStore();
  const section = useAccordion();
  if (!settings) return null;
  const m = settings.mascot;
  const patch = (fn: (m: MascotSettings) => MascotSettings) =>
    update((s) => ({ ...s, mascot: fn(s.mascot) })).catch((e) => toast.error(errorMessage(e)));
  const patchApp = (fn: (s: AppSettings) => AppSettings) => update(fn).catch((e) => toast.error(errorMessage(e)));
  const random = (r: Partial<MascotSettings["random"]>) => patch((x) => ({ ...x, random: { ...x.random, ...r } }));
  const sound = (r: Partial<MascotSettings["sound"]>) => patch((x) => ({ ...x, sound: { ...x.sound, ...r } }));

  return (
    <div className="flex flex-col gap-2">
      {/* Master switch: the only always-visible control. */}
      <Card>
        <div className="flex items-center justify-between gap-4 px-3 py-3">
          <div className="min-w-0">
            <p className="text-[14px] font-semibold">Mascot</p>
            <p className="text-[11.5px] text-faint">{m.enabled ? "On: your mascot can appear on your desktop." : "Off: your mascot never appears."}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className={cn("text-[12px] font-semibold", m.enabled ? "text-accent" : "text-faint")}>{m.enabled ? "On" : "Off"}</span>
            <Toggle checked={m.enabled} onChange={(v) => patch((x) => ({ ...x, enabled: v }))} label="Mascot on or off" />
          </div>
        </div>
      </Card>

      <div className={cn("flex flex-col gap-2 transition-opacity", !m.enabled && "opacity-50")}>
        <AccordionSection
          title="Reminders"
          summary={m.scheduled.enabled ? `Appears for reminders · snooze ${settings.snoozeMinutes} min` : "Doesn't appear for reminders"}
          open={section.isOpen("reminders")}
          onToggle={() => section.toggle("reminders")}
        >
          <Row label="Appear for reminders" hint="Routines, tasks with a due time, events and reminders.">
            <Toggle checked={m.scheduled.enabled} onChange={(v) => patch((x) => ({ ...x, scheduled: { ...x.scheduled, enabled: v } }))} />
          </Row>
          <Row label="Snooze button waits" hint="The Snooze button on the mascot's speech bubble during a reminder.">
            <NumberStepper value={settings.snoozeMinutes} min={1} max={240} step={5} suffix="min" onChange={(v) => patchApp((s) => ({ ...s, snoozeMinutes: v }))} />
          </Row>
          <Row label="Celebrate completions" hint="When you tick off a task or routine, or press Done! on the mascot.">
            <Toggle checked={m.scheduled.celebrateCompletions} onChange={(v) => patch((x) => ({ ...x, scheduled: { ...x.scheduled, celebrateCompletions: v } }))} />
          </Row>
        </AccordionSection>

        <AccordionSection
          title="Random visits"
          summary={m.random.enabled ? `Up to ${m.random.maxPerDay} a day · at most every ${minutesLabel(m.random.minMinutesBetween)}` : "Off"}
          open={section.isOpen("random")}
          onToggle={() => section.toggle("random")}
        >
          <Row label="Random visits" hint="Drops by now and then with one of your lines. Never during quiet hours or fullscreen apps.">
            <Toggle checked={m.random.enabled} onChange={(v) => random({ enabled: v })} />
          </Row>
          {m.random.enabled && (
            <>
              <Row label="At most once every" hint={minutesLabel(m.random.minMinutesBetween)}>
                <NumberStepper value={m.random.minMinutesBetween} min={5} max={1440} step={15} suffix="min" onChange={(v) => random({ minMinutesBetween: v })} />
              </Row>
              <Row label="Max visits per day">
                <NumberStepper value={m.random.maxPerDay} min={1} max={200} onChange={(v) => random({ maxPerDay: v })} />
              </Row>
              <Row label="Active between">
                <div className="flex items-center gap-1.5 text-faint">
                  <TimeInput value={m.random.activeStart} onChange={(v) => random({ activeStart: v })} />–
                  <TimeInput value={m.random.activeEnd} onChange={(v) => random({ activeEnd: v })} />
                </div>
              </Row>
              <Row label="If I close a visit early, stay away for" hint="Closing with ✕ or right-click means “not now”. Visits that leave on their own don't count.">
                <NumberStepper value={m.random.cooldownAfterDismissMinutes} min={0} max={1440} step={15} suffix="min" onChange={(v) => random({ cooldownAfterDismissMinutes: v })} />
              </Row>
              <Row label="Sometimes mention unfinished routines" hint="e.g. “LeetCode is still waiting for you today.”">
                <Toggle checked={m.random.mentionUnfinished} onChange={(v) => random({ mentionUnfinished: v })} />
              </Row>
              <div className="p-2">
                <RandomLines lines={m.random.messages} onChange={(messages) => random({ messages })} />
              </div>
            </>
          )}
        </AccordionSection>

        <AccordionSection
          title="Placement & timing"
          summary={`${CORNER_LABELS[m.position]} · stays ${m.displaySeconds}s${m.quietHoursEnabled ? ` · quiet ${m.quietStart}–${m.quietEnd}` : ""}`}
          open={section.isOpen("placement")}
          onToggle={() => section.toggle("placement")}
        >
          <PlacementPreview />
          <Row label="Corner">
            <Select value={m.position} onChange={(e) => patch((x) => ({ ...x, position: e.target.value as MascotSettings["position"] }))} className="w-40">
              {Object.entries(CORNER_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {value === "random" ? "Random (each visit)" : label}
                </option>
              ))}
            </Select>
          </Row>
          <Row label="Screen">
            <Select value={m.monitor} onChange={(e) => patch((x) => ({ ...x, monitor: e.target.value }))} className="w-40">
              <option value="primary">Primary display</option>
              <option value="cursor">Where my cursor is</option>
              <option value="0">Display 1</option>
              <option value="1">Display 2</option>
              <option value="2">Display 3</option>
            </Select>
          </Row>
          <Row label="Size" hint={`${m.scale}× pixels`}>
            <input type="range" min={2} max={8} value={m.scale} onChange={(e) => patch((x) => ({ ...x, scale: Number(e.target.value) }))} className="w-32 accent-[var(--accent)]" />
          </Row>
          <Row label="Distance from edge" hint={`${m.offsetX}px`}>
            <input
              type="range"
              min={0}
              max={200}
              value={m.offsetX}
              onChange={(e) => patch((x) => ({ ...x, offsetX: Number(e.target.value), offsetY: Number(e.target.value) }))}
              className="w-32 accent-[var(--accent)]"
            />
          </Row>
          <Row label="Stays on screen for" hint="Hovering the mascot pauses the timer.">
            <NumberStepper value={m.displaySeconds} min={3} max={120} suffix="s" onChange={(v) => patch((x) => ({ ...x, displaySeconds: v }))} />
          </Row>
          <Row label="Stay hidden over fullscreen apps">
            <Toggle checked={m.avoidFullscreen} onChange={(v) => patch((x) => ({ ...x, avoidFullscreen: v }))} />
          </Row>
          <Row label="Quiet hours" hint="The mascot doesn't appear during these hours.">
            <Toggle checked={m.quietHoursEnabled} onChange={(v) => patch((x) => ({ ...x, quietHoursEnabled: v }))} />
          </Row>
          {m.quietHoursEnabled && (
            <Row label="Quiet between">
              <div className="flex items-center gap-1.5 text-faint">
                <TimeInput value={m.quietStart} onChange={(v) => patch((x) => ({ ...x, quietStart: v }))} />–
                <TimeInput value={m.quietEnd} onChange={(v) => patch((x) => ({ ...x, quietEnd: v }))} />
              </div>
            </Row>
          )}
        </AccordionSection>

        <AccordionSection
          title="Sound"
          summary={m.sound.enabled ? `On · ${Math.round(m.sound.volume * 100)}% volume` : "Off"}
          open={section.isOpen("sound")}
          onToggle={() => section.toggle("sound")}
        >
          <Row label="Sound effects" hint="Little 8-bit sounds when your mascot shows up.">
            <Toggle checked={m.sound.enabled} onChange={(v) => sound({ enabled: v })} />
          </Row>
          {m.sound.enabled && (
            <>
              <Row label="Volume" hint={`${Math.round(m.sound.volume * 100)}%`}>
                <input
                  type="range"
                  min={5}
                  max={100}
                  value={Math.round(m.sound.volume * 100)}
                  onChange={(e) => sound({ volume: Number(e.target.value) / 100 })}
                  onPointerUp={() => playSound(soundFor("visit", m.sound.picks), m.sound.volume)}
                  className="w-32 accent-[var(--accent)]"
                />
              </Row>
              <Row label="Play on random visits" hint="Off by default so visits never startle you.">
                <Toggle checked={m.sound.randomVisits} onChange={(v) => sound({ randomVisits: v })} />
              </Row>
              <Row label="Click and dismiss sounds">
                <Toggle checked={m.sound.clicks} onChange={(v) => sound({ clicks: v })} />
              </Row>
              <div className="px-2.5 py-2.5">
                <p className="mb-2 flex items-center gap-1.5 text-[13px]">
                  <Volume2 size={13} className="text-faint" /> Sound for each moment
                </p>
                <div className="flex flex-col gap-1.5">
                  {SOUND_SLOTS.map(({ key, label }) => {
                    const current = soundFor(key, m.sound.picks);
                    const muted = (key === "click" || key === "dismiss") && !m.sound.clicks;
                    return (
                      <div key={key} className={cn("flex items-center gap-2", muted && "opacity-50")}>
                        <span className="w-[118px] shrink-0 text-[12.5px] text-muted">{label}</span>
                        <Select
                          value={current}
                          onChange={(e) => {
                            sound({ picks: { ...DEFAULT_PICKS, ...m.sound.picks, [key]: e.target.value } });
                            playSound(e.target.value, m.sound.volume);
                          }}
                          className="h-7 min-w-0 flex-1 text-[12.5px]"
                        >
                          {Object.entries(SOUNDS).map(([id, def]) => (
                            <option key={id} value={id}>
                              {def.label}
                            </option>
                          ))}
                          <option value={NONE}>None (silent)</option>
                        </Select>
                        <IconButton label={`Play ${label.toLowerCase()} sound`} size="sm" disabled={current === NONE} onClick={() => playSound(current, m.sound.volume)}>
                          <Play size={11} />
                        </IconButton>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </AccordionSection>
      </div>
    </div>
  );
}
