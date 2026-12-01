import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

const DURATION_MS = 260;
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

/** One-open-at-a-time state for a group of collapsible sections. */
export function useAccordion(initial: string | null = null) {
  const [openId, setOpenId] = useState<string | null>(initial);
  return {
    isOpen: (id: string) => openId === id,
    toggle: (id: string) => setOpenId((cur) => (cur === id ? null : id)),
  };
}

/**
 * A collapsible settings section. The header always shows a one-line summary
 * so the current state is visible without opening it.
 *
 * Opening and closing both animate: content mounts, then expands; on close it
 * collapses first and unmounts only after the animation (so things like live
 * previews stop once it's closed).
 */
export function AccordionSection({
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  summary?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(open);
  const [expanded, setExpanded] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      // Expand on the next frame so the browser animates from the collapsed size.
      const raf = requestAnimationFrame(() => requestAnimationFrame(() => setExpanded(true)));
      return () => cancelAnimationFrame(raf);
    }
    setExpanded(false);
    const t = window.setTimeout(() => setMounted(false), DURATION_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-surface-2"
      >
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-medium">{title}</p>
          {summary && <p className="truncate text-[11.5px] text-faint">{summary}</p>}
        </div>
        <ChevronDown
          size={15}
          className="shrink-0 text-faint transition-transform"
          style={{ transitionDuration: `${DURATION_MS}ms`, transitionTimingFunction: EASE, transform: open ? "rotate(180deg)" : undefined }}
        />
      </button>
      <div
        className="grid"
        style={{
          gridTemplateRows: expanded ? "1fr" : "0fr",
          transition: `grid-template-rows ${DURATION_MS}ms ${EASE}`,
        }}
      >
        <div className="min-h-0 overflow-hidden">
          {mounted && (
            <div
              className="divide-y divide-line border-t border-line transition-opacity"
              style={{ opacity: expanded ? 1 : 0, transitionDuration: `${DURATION_MS}ms` }}
            >
              {children}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
