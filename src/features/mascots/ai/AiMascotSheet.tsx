import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { Check, ClipboardCopy, FolderOpen, PackageOpen, TriangleAlert } from "lucide-react";
import { buildMascotPrompt } from "./prompt";
import { buildMascotFromPack, type ImportResult } from "./importPack";
import { filesFromDataTransfer, filesFromInput } from "./readDrop";
import { mascotsApi } from "../api";
import { decodeMascot } from "../engine/model";
import { resolveAnimation, type MascotMeta } from "../engine/format";
import { SpriteCanvas } from "../components/SpriteCanvas";
import { errorMessage } from "@/shared/api/ipc";
import { Button, Field, Input, Segmented, Textarea } from "@/shared/ui/primitives";
import { Sheet } from "@/shared/ui/Sheet";
import { toast } from "@/shared/ui/toast";
import { cn } from "@/shared/lib/cn";

const SIZES = [16, 24, 32, 48, 64];

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="flex gap-3">
      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-accent font-pixel text-[13px] text-accent-fg">{n}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <h3 className="text-[13.5px] font-semibold">{title}</h3>
        {children}
      </div>
    </section>
  );
}

export function AiMascotSheet({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (m: MascotMeta) => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [size, setSize] = useState(32);
  const [copied, setCopied] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const zipInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setResult(null);
      setError(null);
      setCopied(false);
    }
  }, [open]);

  const prompt = useMemo(() => buildMascotPrompt({ name, description, size }), [name, description, size]);
  const preview = useMemo(() => (result ? decodeMascot(result.project) : null), [result]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      toast.success("Prompt copied. Paste it into Claude or ChatGPT.");
    } catch {
      setShowPrompt(true);
      toast.info("Couldn't copy automatically. Select the prompt below and copy it.");
    }
  };

  const load = async (read: () => Promise<{ path: string; bytes: Uint8Array }[]>) => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const files = await read();
      const r = await buildMascotFromPack(files);
      if (name.trim() && r.project.name === "AI Mascot") r.project.name = name.trim().slice(0, 60);
      setResult(r);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void load(() => filesFromDataTransfer(e.dataTransfer));
  };

  const save = async () => {
    if (!result) return;
    setBusy(true);
    try {
      const meta = await mascotsApi.save(result.project);
      toast.success(`${meta.name} joined your mascots!`);
      onCreated(meta);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Create a mascot with AI"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" disabled={!result || busy} onClick={() => void save()}>
            Add to my mascots
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Step n={1} title="Describe your character">
          <Field label="Name">
            <Input value={name} maxLength={60} placeholder="e.g. Pebble" onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="What does it look like?">
            <Textarea
              rows={3}
              maxLength={600}
              value={description}
              placeholder="e.g. a sleepy blue penguin with a red scarf and big round eyes"
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <Field label="Pixel size" hint="32 is a good balance of detail and chunky pixel charm.">
            <Segmented value={size} onChange={setSize} options={SIZES.map((s) => ({ value: s, label: `${s}` }))} />
          </Field>
        </Step>

        <Step n={2} title="Copy the prompt and paste it into Claude or ChatGPT">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" icon={copied ? <Check size={13} /> : <ClipboardCopy size={13} />} onClick={() => void copy()}>
              {copied ? "Copied" : "Copy prompt"}
            </Button>
            <button className="text-[12px] text-muted underline-offset-2 hover:text-fg hover:underline" onClick={() => setShowPrompt((v) => !v)}>
              {showPrompt ? "Hide prompt" : "Show prompt"}
            </button>
          </div>
          {showPrompt && <Textarea readOnly rows={8} value={prompt} className="font-mono text-[11px]" onFocus={(e) => e.target.select()} />}
          <p className="text-[11.5px] text-faint">The AI draws all 10 expressions as pixel-art PNGs and gives you a .zip to download. Ask it to fix anything you don't like before downloading.</p>
        </Step>

        <Step n={3} title="Drop the .zip (or the unzipped folder) here">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              "flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors",
              dragging ? "border-accent bg-accent/10" : "border-line-strong bg-surface",
            )}
          >
            {busy ? (
              <p className="text-[12.5px] text-muted">Reading your mascot…</p>
            ) : preview ? (
              <>
                <div className="checker rounded-lg p-2">
                  <SpriteCanvas mascot={preview} animationId={resolveAnimation(preview, "idle")} scale={Math.max(1, Math.floor(96 / preview.width))} />
                </div>
                <p className="font-pixel text-[15px]">{preview.name}</p>
                <p className="text-[11.5px] text-faint">
                  {result!.stats.animations} animations · {result!.stats.frames} frames · {result!.stats.colors} colors · {result!.stats.size}px
                </p>
              </>
            ) : (
              <>
                <PackageOpen size={22} className="text-faint" />
                <p className="text-[12.5px] text-muted">Drag the zip or folder onto this box</p>
              </>
            )}
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" icon={<PackageOpen size={13} />} onClick={() => zipInput.current?.click()}>
                Choose .zip
              </Button>
              <Button size="sm" variant="ghost" icon={<FolderOpen size={13} />} onClick={() => folderInput.current?.click()}>
                Choose folder
              </Button>
            </div>
            <input
              ref={zipInput}
              type="file"
              accept=".zip,image/png,application/json"
              multiple
              hidden
              onChange={(e) => e.target.files?.length && void load(() => filesFromInput(e.target.files!))}
            />
            <input
              ref={folderInput}
              type="file"
              hidden
              {...({ webkitdirectory: "" } as Record<string, string>)}
              onChange={(e) => e.target.files?.length && void load(() => filesFromInput(e.target.files!))}
            />
          </div>
          {error && (
            <p className="flex items-start gap-1.5 text-[12px] text-danger">
              <TriangleAlert size={13} className="mt-0.5 shrink-0" /> {error}
            </p>
          )}
          {result && result.warnings.length > 0 && (
            <ul className="flex flex-col gap-0.5 text-[11.5px] text-faint">
              {result.warnings.map((w) => (
                <li key={w}>• {w}</li>
              ))}
            </ul>
          )}
        </Step>
      </div>
    </Sheet>
  );
}
