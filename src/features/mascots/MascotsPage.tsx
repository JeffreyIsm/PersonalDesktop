import { useEffect, useRef, useState } from "react";
import { Copy, Download, MonitorUp, Palette, Plus, RotateCcw, Sparkles, Trash2, Upload } from "lucide-react";
import { mascotsApi } from "./api";
import { MASCOT_EVENTS, resolveAnimation, type MascotMeta } from "./engine/format";
import { SpriteCanvas } from "./components/SpriteCanvas";
import { MascotBehavior } from "./MascotBehavior";
import { AiMascotSheet } from "./ai/AiMascotSheet";
import { useMascot } from "./useMascots";
import { useSettingsStore } from "@/features/settings/store";
import { errorMessage } from "@/shared/api/ipc";
import { useQuery } from "@/shared/hooks/useQuery";
import { Button, IconButton, Segmented, SectionLabel } from "@/shared/ui/primitives";
import { Sheet } from "@/shared/ui/Sheet";
import { toast } from "@/shared/ui/toast";
import { cn } from "@/shared/lib/cn";

function MascotThumb({ meta, active, onSelect }: { meta: MascotMeta; active: boolean; onSelect: () => void }) {
  const mascot = useMascot(meta.id, meta.updatedAt);
  const scale = Math.max(1, Math.floor(56 / Math.max(meta.width, meta.height)));
  return (
    <button
      onClick={onSelect}
      className={cn(
        "group flex flex-col items-center gap-1.5 rounded-xl border p-2.5 transition-colors",
        active ? "border-accent/60 bg-accent/8" : "border-line bg-surface hover:bg-surface-2",
      )}
    >
      <div className="flex h-16 items-center justify-center">
        {mascot && <SpriteCanvas mascot={mascot} animationId={resolveAnimation(mascot, "idle")} scale={scale} />}
      </div>
      <span className="w-full truncate text-center text-[12px] font-medium">{meta.name}</span>
    </button>
  );
}

export default function MascotsPage() {
  const [tab, setTab] = useState<"library" | "behavior">("library");
  const { data: metas } = useQuery(mascotsApi.list, ["mascots"]);
  const { settings, update } = useSettingsStore();
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<MascotMeta | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [event, setEvent] = useState("idle");
  // One-shot animations (e.g. Excited) replay after a pause; the chosen chip stays selected.
  const [replay, setReplay] = useState(0);
  const replayTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(replayTimer.current), []);
  const choose = (key: string) => {
    window.clearTimeout(replayTimer.current);
    setEvent(key);
    setReplay((n) => n + 1);
  };

  const all = metas ?? [];
  const activeId = settings?.mascot.activeMascotId && all.some((m) => m.id === settings.mascot.activeMascotId) ? settings.mascot.activeMascotId : all[0]?.id;
  const focusId = selected && all.some((m) => m.id === selected) ? selected : activeId;
  const focus = all.find((m) => m.id === focusId);
  const mascot = useMascot(focus?.id, focus?.updatedAt);
  const isActive = focus?.id === activeId;

  const run = (p: Promise<unknown>, ok?: string) =>
    p.then(() => ok && toast.success(ok)).catch((e) => toast.error(errorMessage(e)));

  const heroScale = mascot ? Math.max(1, Math.floor(120 / Math.max(mascot.width, mascot.height))) : 4;
  const animId = mascot ? resolveAnimation(mascot, event) : "";

  return (
    <div className="flex flex-col gap-2 pt-1">
      <div className="flex items-center justify-between px-1">
        <h1 className="font-display text-[20px] font-semibold tracking-tight">Mascots</h1>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "library", label: "Library" },
            { value: "behavior", label: "Behavior" },
          ]}
        />
      </div>

      {tab === "behavior" ? (
        <MascotBehavior />
      ) : (
        <>
          {focus && (
            <div className="overflow-hidden rounded-2xl border border-line bg-surface">
              <div className="checker relative flex h-[170px] items-center justify-center">
                {mascot && <SpriteCanvas mascot={mascot} animationId={animId} scale={heroScale} restartKey={`${event}-${replay}`} onEnd={() => { replayTimer.current = window.setTimeout(() => setReplay((n) => n + 1), 900); }} />}
                {isActive && (
                  <span className="absolute left-2.5 top-2.5 rounded-md bg-accent px-1.5 py-0.5 font-pixel text-[11px] text-accent-fg">ACTIVE</span>
                )}
              </div>
              <div className="flex flex-col gap-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-pixel text-[17px] leading-tight">{focus.name}</p>
                    <p className="truncate text-[11.5px] text-faint">
                      {focus.width}×{focus.height} · {mascot?.animations.length ?? "–"} animations{focus.isSample ? " · sample" : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {!isActive && (
                      <Button size="sm" variant="primary" onClick={() => void update((s) => ({ ...s, mascot: { ...s.mascot, activeMascotId: focus.id } }))}>
                        Use this one
                      </Button>
                    )}
                    <Button size="sm" icon={<Palette size={13} />} onClick={() => run(mascotsApi.openStudio(focus.id))}>
                      Edit
                    </Button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {MASCOT_EVENTS.map((e) => (
                    <button
                      key={e.key}
                      title={e.description}
                      onClick={() => choose(e.key)}
                      className={cn(
                        "h-6 rounded-md px-2 text-[11.5px] font-medium transition-colors",
                        event === e.key ? "bg-surface-3 text-fg" : "text-muted hover:bg-surface-2",
                      )}
                    >
                      {e.label}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => run(mascotsApi.preview(event, `Hi! This is my ${MASCOT_EVENTS.find((e) => e.key === event)?.label.toLowerCase() ?? "idle"} look.`, focus.id))}
                  className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 font-pixel text-[15px] text-accent-fg transition-[transform,box-shadow,filter] duration-100 hover:brightness-105 active:translate-y-[2px]"
                  style={{ boxShadow: "0 3px 0 color-mix(in srgb, var(--accent) 50%, #000)" }}
                >
                  <MonitorUp size={16} />
                  Preview on desktop
                  <span className="font-sans text-[11.5px] font-medium opacity-70">· {MASCOT_EVENTS.find((e) => e.key === event)?.label}</span>
                </button>
                <div className="flex items-center gap-1 border-t border-line pt-2">
                  <span className="text-[11.5px] text-faint">Pick an animation above, then preview it on your screen.</span>
                  <div className="ml-auto flex gap-0.5">
                    <IconButton label="Duplicate" size="sm" onClick={() => run(mascotsApi.duplicate(focus.id), "Duplicated")}>
                      <Copy size={13} />
                    </IconButton>
                    <IconButton
                      label="Export"
                      size="sm"
                      onClick={() => mascotsApi.exportToFile(focus.id).then((p) => p && toast.success("Exported")).catch((e) => toast.error(errorMessage(e)))}
                    >
                      <Download size={13} />
                    </IconButton>
                    <IconButton label="Delete" size="sm" onClick={() => setConfirmDelete(focus)}>
                      <Trash2 size={13} />
                    </IconButton>
                  </div>
                </div>
              </div>
            </div>
          )}

          <SectionLabel
            right={
              <div className="flex gap-0.5">
                <IconButton label="Import mascot" size="sm" onClick={() => mascotsApi.importFromFile().then((m) => m && toast.success(`Imported ${m.name}`)).catch((e) => toast.error(errorMessage(e)))}>
                  <Upload size={13} />
                </IconButton>
                <IconButton label="Restore sample mascots" size="sm" onClick={() => mascotsApi.restoreSamples().then((n) => toast.info(n ? `Restored ${n} sample${n > 1 ? "s" : ""}` : "All samples are already here"))}>
                  <RotateCcw size={13} />
                </IconButton>
              </div>
            }
          >
            Your mascots
          </SectionLabel>
          <div className="grid grid-cols-3 gap-2">
            {all.map((m) => (
              <MascotThumb key={m.id} meta={m} active={m.id === focusId} onSelect={() => { setSelected(m.id); choose("idle"); }} />
            ))}
            <button
              onClick={() => run(mascotsApi.openStudio())}
              className="flex min-h-[104px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong text-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <Plus size={18} />
              <span className="text-[12px] font-medium">Create</span>
            </button>
            <button
              onClick={() => setAiOpen(true)}
              className="flex min-h-[104px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-accent/50 bg-accent/5 text-accent transition-colors hover:bg-accent/10"
            >
              <Sparkles size={18} />
              <span className="text-[12px] font-medium">Create with AI</span>
            </button>
          </div>
        </>
      )}

      <AiMascotSheet
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        onCreated={(meta) => {
          setSelected(meta.id);
          choose("idle");
        }}
      />

      <Sheet
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title={`Delete ${confirmDelete?.name ?? "mascot"}?`}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              icon={<Trash2 size={13} />}
              onClick={() => {
                const target = confirmDelete;
                setConfirmDelete(null);
                if (target) run(mascotsApi.remove(target.id), `Deleted ${target.name}`);
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-2 text-[13px] text-muted">
          <p>This permanently removes its artwork, animations and voice lines.</p>
          {confirmDelete?.id === activeId && <p>It's your active mascot, so TickBit will switch to another one.</p>}
          {confirmDelete?.isSample ? (
            <p>It's a sample mascot, so you can bring it back later with “Restore sample mascots”.</p>
          ) : (
            <p>Want a backup? Cancel and use Export first.</p>
          )}
        </div>
      </Sheet>
    </div>
  );
}
