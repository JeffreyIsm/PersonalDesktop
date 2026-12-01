import { useEffect, useState } from "react";
import { useSettingsStore } from "@/features/settings/store";
import { Card, Row } from "@/features/settings/SettingsPage";
import { errorMessage } from "@/shared/api/ipc";
import { mascotsApi } from "./api";
import { Button, Input, Segmented, SectionLabel, Select, Textarea, Toggle } from "@/shared/ui/primitives";
import { toast } from "@/shared/ui/toast";
import type { MascotSettings } from "@/shared/types";

function TimeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <Input type="time" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} className="w-[104px]" />;
}

export function MascotBehavior() {
  const { settings, update } = useSettingsStore();
  const [messages, setMessages] = useState("");
  useEffect(() => {
    if (settings) setMessages(settings.mascot.random.messages.join("\n"));
  }, [settings?.mascot.random.messages.join("\n")]);
  if (!settings) return null;
  const m = settings.mascot;
  const patch = (fn: (m: MascotSettings) => MascotSettings) =>
    update((s) => ({ ...s, mascot: fn(s.mascot) })).catch((e) => toast.error(errorMessage(e)));

  return (
    <div className="flex flex-col">
      <Card>
        <Row label="Desktop mascot" hint="Master switch for all appearances.">
          <Toggle checked={m.enabled} onChange={(v) => patch((x) => ({ ...x, enabled: v }))} />
        </Row>
        <Row label="Pause for an hour">
          <Button size="sm" onClick={() => mascotsApi.pause(60).then(() => toast.info("Mascot paused for 1 hour"))}>
            Pause
          </Button>
        </Row>
      </Card>

      <SectionLabel>Scheduled appearances</SectionLabel>
      <Card>
        <Row label="Show up for reminders" hint="When something you scheduled is due.">
          <Toggle checked={m.scheduled.enabled} onChange={(v) => patch((x) => ({ ...x, scheduled: { ...x.scheduled, enabled: v } }))} />
        </Row>
        {m.scheduled.enabled && (
          <>
            <Row label="Routines">
              <Toggle checked={m.scheduled.routines} onChange={(v) => patch((x) => ({ ...x, scheduled: { ...x.scheduled, routines: v } }))} />
            </Row>
            <Row label="Tasks with a due time">
              <Toggle checked={m.scheduled.tasks} onChange={(v) => patch((x) => ({ ...x, scheduled: { ...x.scheduled, tasks: v } }))} />
            </Row>
            <Row label="Events and reminders">
              <Toggle checked={m.scheduled.events} onChange={(v) => patch((x) => ({ ...x, scheduled: { ...x.scheduled, events: v } }))} />
            </Row>
          </>
        )}
        <Row label="Celebrate completions" hint="A quick cheer when you finish something.">
          <Toggle
            checked={m.scheduled.celebrateCompletions}
            onChange={(v) => patch((x) => ({ ...x, scheduled: { ...x.scheduled, celebrateCompletions: v } }))}
          />
        </Row>
      </Card>

      <SectionLabel>Random visits</SectionLabel>
      <Card>
        <Row label="Occasional check-ins" hint="Gentle encouragement, never during quiet hours or fullscreen apps.">
          <Toggle checked={m.random.enabled} onChange={(v) => patch((x) => ({ ...x, random: { ...x.random, enabled: v } }))} />
        </Row>
        {m.random.enabled && (
          <>
            <Row label="At most once every">
              <Select
                value={m.random.minMinutesBetween}
                onChange={(e) => patch((x) => ({ ...x, random: { ...x.random, minMinutesBetween: Number(e.target.value) } }))}
                className="w-28"
              >
                {[30, 60, 90, 120, 180, 240].map((v) => (
                  <option key={v} value={v}>
                    {v < 60 ? `${v} min` : `${v / 60} h${v % 60 ? " 30" : ""}`.replace("1.5", "1½")}
                  </option>
                ))}
              </Select>
            </Row>
            <Row label="Max visits per day">
              <Segmented
                value={m.random.maxPerDay}
                onChange={(v) => patch((x) => ({ ...x, random: { ...x.random, maxPerDay: v } }))}
                options={[2, 4, 6, 10].map((v) => ({ value: v, label: String(v) }))}
              />
            </Row>
            <Row label="Active between">
              <div className="flex items-center gap-1.5 text-faint">
                <TimeInput value={m.random.activeStart} onChange={(v) => patch((x) => ({ ...x, random: { ...x.random, activeStart: v } }))} />–
                <TimeInput value={m.random.activeEnd} onChange={(v) => patch((x) => ({ ...x, random: { ...x.random, activeEnd: v } }))} />
              </div>
            </Row>
            <Row label="After I dismiss one, wait">
              <Select
                value={m.random.cooldownAfterDismissMinutes}
                onChange={(e) => patch((x) => ({ ...x, random: { ...x.random, cooldownAfterDismissMinutes: Number(e.target.value) } }))}
                className="w-28"
              >
                {[0, 30, 60, 120, 240, 480].map((v) => (
                  <option key={v} value={v}>
                    {v === 0 ? "No wait" : v < 60 ? `${v} min` : `${v / 60} h`}
                  </option>
                ))}
              </Select>
            </Row>
            <Row label="Mention unfinished routines">
              <Toggle checked={m.random.mentionUnfinished} onChange={(v) => patch((x) => ({ ...x, random: { ...x.random, mentionUnfinished: v } }))} />
            </Row>
            <div className="px-2.5 py-2.5">
              <p className="mb-1.5 text-[13px]">Encouragement lines</p>
              <Textarea
                rows={4}
                value={messages}
                onChange={(e) => setMessages(e.target.value)}
                onBlur={() => patch((x) => ({ ...x, random: { ...x.random, messages: messages.split("\n").map((s) => s.trim()).filter(Boolean) } }))}
                placeholder="One message per line"
              />
            </div>
          </>
        )}
      </Card>

      <SectionLabel>Placement & timing</SectionLabel>
      <Card>
        <Row label="Corner">
          <Select value={m.position} onChange={(e) => patch((x) => ({ ...x, position: e.target.value as MascotSettings["position"] }))} className="w-36">
            <option value="bottom-right">Bottom right</option>
            <option value="bottom-left">Bottom left</option>
            <option value="top-right">Top right</option>
            <option value="top-left">Top left</option>
          </Select>
        </Row>
        <Row label="Screen">
          <Select value={m.monitor} onChange={(e) => patch((x) => ({ ...x, monitor: e.target.value }))} className="w-36">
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
        <Row label="Stays on screen for">
          <Segmented
            value={m.displaySeconds}
            onChange={(v) => patch((x) => ({ ...x, displaySeconds: v }))}
            options={[6, 12, 20, 40].map((v) => ({ value: v, label: `${v}s` }))}
          />
        </Row>
        <Row label="Stay hidden over fullscreen apps">
          <Toggle checked={m.avoidFullscreen} onChange={(v) => patch((x) => ({ ...x, avoidFullscreen: v }))} />
        </Row>
        <Row label="Quiet hours" hint="No appearances (notifications still arrive).">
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
      </Card>
    </div>
  );
}
