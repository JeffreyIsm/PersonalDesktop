import { create } from "zustand";
import { CircleAlert, CircleCheck, Info } from "lucide-react";
import { cn } from "@/shared/lib/cn";

type Tone = "info" | "success" | "error";
interface Toast {
  id: number;
  message: string;
  tone: Tone;
}

const useToasts = create<{ toasts: Toast[]; push: (m: string, t: Tone) => void; drop: (id: number) => void }>((set) => ({
  toasts: [],
  push: (message, tone) => {
    const id = Date.now() + Math.random();
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, message, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === "error" ? 5000 : 2800);
  },
  drop: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const toast = {
  info: (m: string) => useToasts.getState().push(m, "info"),
  success: (m: string) => useToasts.getState().push(m, "success"),
  error: (m: string) => useToasts.getState().push(m, "error"),
};

export function Toaster() {
  const { toasts, drop } = useToasts();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-1.5 px-4">
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => drop(t.id)}
          className={cn(
            "pointer-events-auto flex max-w-full items-center gap-2 rounded-lg border border-line-strong bg-popover",
            "px-3 py-2 text-[12.5px] shadow-lg animate-fade-up",
          )}
        >
          {t.tone === "success" && <CircleCheck size={14} className="shrink-0 text-success" />}
          {t.tone === "error" && <CircleAlert size={14} className="shrink-0 text-danger" />}
          {t.tone === "info" && <Info size={14} className="shrink-0 text-accent" />}
          <span className="text-left">{t.message}</span>
        </button>
      ))}
    </div>
  );
}
