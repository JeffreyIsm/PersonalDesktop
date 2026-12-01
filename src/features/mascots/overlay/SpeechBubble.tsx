import { useEffect, useState, type Ref } from "react";
import { X } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import type { Alert } from "@/shared/types";

/** A chunky pixel-style speech bubble with a typewriter reveal. */
export function SpeechBubble({
  message,
  alert,
  tail,
  tailUp,
  onAction,
  onClose,
  closeRef,
}: {
  message: string;
  alert: Alert | null;
  tail: "left" | "right";
  tailUp: boolean;
  onAction: (a: "done" | "snooze" | "open") => void;
  onClose: () => void;
  closeRef?: Ref<HTMLButtonElement>;
}) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return setShown(message.length);
    const id = window.setInterval(() => setShown((n) => (n >= message.length ? n : n + 1)), 22);
    return () => window.clearInterval(id);
  }, [message]);

  const canComplete = alert && alert.source !== "reminder";

  return (
    <div className="relative" style={{ filter: "drop-shadow(0 6px 0 rgb(0 0 0 / 0.18))" }}>
      <div className="relative border-[3px] border-[#2b2233] bg-[#fff8ec] px-3.5 py-2.5 text-[#2b2233]" style={{ borderRadius: 4, boxShadow: "inset -3px -3px 0 #f0e2c8" }}>
        <button
          ref={closeRef}
          aria-label="Dismiss"
          onClick={onClose}
          className="absolute -right-2.5 -top-2.5 flex size-5 items-center justify-center border-2 border-[#2b2233] bg-[#fff8ec] text-[#2b2233] hover:bg-[#ffe1b8]"
          style={{ borderRadius: 3 }}
        >
          <X size={11} strokeWidth={3} />
        </button>
        {alert && <p className="mb-0.5 font-sans text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#b0603a]">{alert.title}</p>}
        <p className="font-sans text-[14px] font-medium leading-snug">
          {message.slice(0, shown)}
          <span className="invisible">{message.slice(shown)}</span>
        </p>
        {alert && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {canComplete && <PixelButton primary onClick={() => onAction("done")}>Done!</PixelButton>}
            <PixelButton onClick={() => onAction("snooze")}>Snooze</PixelButton>
            <PixelButton onClick={() => onAction("open")}>Open</PixelButton>
          </div>
        )}
      </div>
      {/* pixel tail */}
      <div
        className={cn("absolute flex", tail === "right" ? "right-6" : "left-6", tailUp ? "-top-[9px] flex-col-reverse" : "-bottom-[9px] flex-col")}
        aria-hidden
      >
        <div className="h-[3px] w-[15px] bg-[#fff8ec] shadow-[inset_3px_0_0_#2b2233,inset_-3px_0_0_#2b2233]" />
        <div className={cn("h-[3px] w-[9px] bg-[#fff8ec] shadow-[inset_3px_0_0_#2b2233,inset_-3px_0_0_#2b2233]", tail === "right" ? "ml-[6px]" : "")} />
        <div className={cn("h-[3px] w-[3px] bg-[#2b2233]", tail === "right" ? "ml-[12px]" : "")} />
      </div>
    </div>
  );
}

function PixelButton({ children, onClick, primary }: { children: React.ReactNode; onClick: () => void; primary?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "border-2 border-[#2b2233] px-2 py-0.5 font-sans text-[12px] font-semibold leading-tight transition-transform active:translate-y-px",
        primary ? "bg-[#f2a65a] text-[#2b2233] hover:brightness-105" : "bg-white text-[#2b2233] hover:bg-[#ffe9cc]",
      )}
      style={{ borderRadius: 3, boxShadow: "0 2px 0 #2b2233" }}
    >
      {children}
    </button>
  );
}
