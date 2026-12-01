import { useState, type ReactNode } from "react";
import { Power } from "lucide-react";
import { useSettingsStore } from "./store";
import { call, errorMessage } from "@/shared/api/ipc";
import { Button, Segmented, SectionLabel, Toggle } from "@/shared/ui/primitives";
import { isMac } from "@/shared/ui/Titlebar";
import { toast } from "@/shared/ui/toast";
import { cn } from "@/shared/lib/cn";
import { offsetLabel } from "@/shared/lib/dates";
import type { AppSettings } from "@/shared/types";

const ACCENTS: Record<string, string> = { apricot: "#f2a65a", mint: "#5ccfa3", lilac: "#a99cf5", sky: "#6bb6f5", rose: "#f27a9b" };

export function Row({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-2.5 py-2.5">
      <div className="min-w-0">
        <p className="text-[13px]">{label}</p>
        {hint && <p className="text-[11.5px] text-faint">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-[var(--border)] rounded-xl border border-line bg-surface">{children}</div>;
}

function prettyShortcut(s: string): string {
  return s
    .replace("CommandOrControl", isMac ? "⌘" : "Ctrl")
    .replace("Alt", isMac ? "⌥" : "Alt")
    .replace("Shift", isMac ? "⇧" : "Shift")
    .split("+")
    .join(isMac ? "" : " + ");
}

function ShortcutRecorder({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [recording, setRecording] = useState(false);
  return (
    <button
      onClick={() => setRecording(true)}
      onBlur={() => setRecording(false)}
      onKeyDown={(e) => {
        if (!recording) return;
        e.preventDefault();
        if (e.key === "Escape") return setRecording(false);
        if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;
        const mods = [];
        if (e.ctrlKey || e.metaKey) mods.push("CommandOrControl");
        if (e.altKey) mods.push("Alt");
        if (e.shiftKey) mods.push("Shift");
        if (mods.length === 0) return;
        const key = e.code.startsWith("Key") ? e.code.slice(3) : e.code.startsWith("Digit") ? e.code.slice(5) : e.code;
        onChange([...mods, key].join("+"));
        setRecording(false);
      }}
      className={cn(
        "h-7 min-w-28 rounded-lg border px-2.5 text-[12px] font-medium transition-colors",
        recording ? "border-accent bg-accent/10 text-accent" : "border-line bg-surface-2 text-fg hover:bg-surface-3",
      )}
    >
      {recording ? "Press keys…" : prettyShortcut(value) || "Not set"}
    </button>
  );
}

export default function SettingsPage() {
  const { settings, info, update } = useSettingsStore();
  if (!settings) return null;
  const patch = (fn: (s: AppSettings) => AppSettings) => update(fn).catch((e) => toast.error(errorMessage(e)));

  return (
    <div className="flex flex-col pt-1">
      <h1 className="px-1 pb-1 font-display text-[20px] font-semibold tracking-tight">Settings</h1>

      <SectionLabel>Appearance</SectionLabel>
      <Card>
        <Row label="Theme">
          <Segmented
            value={settings.theme}
            onChange={(theme) => patch((s) => ({ ...s, theme }))}
            options={[
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
              { value: "system", label: "Auto" },
            ]}
          />
        </Row>
        <Row label="Accent">
          <div className="flex gap-1.5">
            {Object.entries(ACCENTS).map(([name, color]) => (
              <button
                key={name}
                aria-label={name}
                title={name}
                onClick={() => patch((s) => ({ ...s, accent: name }))}
                className={cn("size-5 rounded-full transition-transform", settings.accent === name && "ring-2 ring-fg ring-offset-2 ring-offset-[rgb(var(--bg-rgb))]")}
                style={{ background: color }}
              />
            ))}
          </div>
        </Row>
        <Row label="Window opacity" hint={`${Math.round(settings.windowOpacity * 100)}%`}>
          <input
            type="range"
            min={50}
            max={100}
            value={Math.round(settings.windowOpacity * 100)}
            onChange={(e) => patch((s) => ({ ...s, windowOpacity: Number(e.target.value) / 100 }))}
            className="w-32 accent-[var(--accent)]"
          />
        </Row>
      </Card>

      <SectionLabel>Window</SectionLabel>
      <Card>
        <Row label="Always on top">
          <Toggle checked={settings.alwaysOnTop} onChange={(v) => patch((s) => ({ ...s, alwaysOnTop: v }))} />
        </Row>
        <Row label="Close to tray" hint="The close button hides Daybit; reminders keep running.">
          <Toggle checked={settings.closeToTray} onChange={(v) => patch((s) => ({ ...s, closeToTray: v }))} />
        </Row>
        <Row label="Launch at login">
          <Toggle checked={settings.launchAtStartup} onChange={(v) => patch((s) => ({ ...s, launchAtStartup: v }))} />
        </Row>
        <Row label="Start hidden in tray">
          <Toggle checked={settings.startMinimized} onChange={(v) => patch((s) => ({ ...s, startMinimized: v }))} />
        </Row>
        <Row label="Show / hide shortcut" hint="Works from anywhere.">
          <ShortcutRecorder value={settings.globalShortcut} onChange={(v) => patch((s) => ({ ...s, globalShortcut: v }))} />
        </Row>
      </Card>

      <SectionLabel>Notifications</SectionLabel>
      <Card>
        <Row label="Desktop notifications" hint="Your mascot can appear even when these are off.">
          <Toggle checked={settings.notificationsEnabled} onChange={(v) => patch((s) => ({ ...s, notificationsEnabled: v }))} />
        </Row>
        <Row label="Snooze length">
          <Segmented
            value={settings.snoozeMinutes}
            onChange={(v) => patch((s) => ({ ...s, snoozeMinutes: v }))}
            options={[5, 10, 15, 30].map((m) => ({ value: m, label: `${m}m` }))}
          />
        </Row>
        <Row label="Default event alert" hint={settings.defaultEventOffsets.map(offsetLabel).join(", ") || "At time"}>
          <Segmented
            value={settings.defaultEventOffsets[0] ?? 0}
            onChange={(v) => patch((s) => ({ ...s, defaultEventOffsets: [v] }))}
            options={[0, 5, 10, 15, 30].map((m) => ({ value: m, label: m === 0 ? "0" : `${m}m` }))}
          />
        </Row>
      </Card>

      <SectionLabel>About</SectionLabel>
      <Card>
        <Row label="Version" hint={info ? `${info.platform}` : undefined}>
          <span className="text-[12px] text-muted">{info?.version ?? "–"}</span>
        </Row>
        <Row label="Data folder" hint={<span className="break-all select-text">{info?.dataDir}</span>}>
          <span />
        </Row>
        <Row label="Quit Daybit" hint="Reminders and the mascot stop until you open Daybit again.">
          <Button variant="danger" size="sm" icon={<Power size={13} />} onClick={() => void call("app_quit")}>
            Quit
          </Button>
        </Row>
      </Card>
    </div>
  );
}
