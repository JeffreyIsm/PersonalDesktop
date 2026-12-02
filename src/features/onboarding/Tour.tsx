import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useUi } from "@/app/uiStore";
import { Button, IconButton } from "@/shared/ui/primitives";
import { cn } from "@/shared/lib/cn";

interface Step {
  /** Page shown behind the card while this step is open. */
  route: string;
  title: string;
  body: string;
}

const IS_MAC = navigator.userAgent.includes("Mac");

/** "CommandOrControl+Alt+Space" -> "Ctrl+Alt+Space" (or "Cmd+Option+Space" on a Mac). */
export function shortcutLabel(accel: string): string {
  return accel
    .split("+")
    .map((k) => {
      if (/^(CommandOrControl|CmdOrCtrl)$/i.test(k)) return IS_MAC ? "Cmd" : "Ctrl";
      if (/^Alt$/i.test(k) && IS_MAC) return "Option";
      return k;
    })
    .join("+");
}

const steps = (shortcut: string): Step[] => [
  {
    route: "daily",
    title: "Welcome to TickBit 👋",
    body: "A quick tour of what's where. Use Next (or the arrow keys), and close it any time with ✕ or Esc.",
  },
  {
    route: "daily",
    title: "Daily: just today",
    body: "Routines due today, tasks due today or overdue, and today's events. Missed reminders show in red at the top. Click a day bar to see that day in the Calendar.",
  },
  {
    route: "calendar",
    title: "Calendar: the big picture",
    body: "Everything by month. Use the chips to show only tasks, events or routines. Click a day to see it. Past days show what you did and what you missed.",
  },
  {
    route: "tasks",
    title: "Tasks: your to-dos",
    body: "Organised into lists like Personal, Work and University. Give a task a due date and time, and the mascot will remind you. Ctrl+N adds a task from anywhere in the app.",
  },
  {
    route: "routines",
    title: "Routines: habits that repeat",
    body: "Every day, weekdays, every few days, monthly… Tick them off each day to keep your streak going.",
  },
  {
    route: "events",
    title: "Events: things at a set time",
    body: "Meetings, classes, appointments. Choose when you want a heads-up, like 10 minutes before.",
  },
  {
    route: "mascots",
    title: "Your desktop mascot",
    body: "It pops up for reminders, cheers when you finish things and visits now and then. Click it to respond, or ✕ to dismiss. If you ignore a reminder, it shows up as missed. Quiet hours, visits and sounds are set here too.",
  },
  {
    route: "mascots",
    title: "Make your own mascot",
    body: "Draw one in the Mascot Studio, or click Create with AI and let an AI draw it for you. Then set it as your active mascot.",
  },
  {
    route: "settings",
    title: "Settings and the tray",
    body: `Theme, window, startup and updates live here. Closing the window keeps TickBit running in the tray so reminders still work.${shortcut ? ` Open it again with ${shortcutLabel(shortcut)}, or` : " Reopen it or"} quit from the tray icon.`,
  },
  {
    route: "daily",
    title: "You're all set",
    body: "Reopen this tour any time with the ? button in the sidebar.",
  },
];

/** Optional guided tour. Walks through the pages and returns to where it started. */
export function Tour({
  shortcut,
  onClose,
  onStep,
}: {
  /** The global shortcut from settings ("" when turned off). */
  shortcut: string;
  onClose: () => void;
  onStep: (route: string | null) => void;
}) {
  const setRoute = useUi((s) => s.setRoute);
  const [STEPS] = useState(() => steps(shortcut));
  const [index, setIndex] = useState(0);
  const startRoute = useRef(useUi.getState().route);
  const step = STEPS[index]!;
  const last = index === STEPS.length - 1;

  useEffect(() => {
    setRoute(step.route);
    onStep(step.route);
  }, [step.route, setRoute, onStep]);

  const close = () => {
    onStep(null);
    setRoute(last ? "daily" : startRoute.current);
    onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeRef.current();
      } else if (e.key === "ArrowRight") setIndex((i) => Math.min(i + 1, STEPS.length - 1));
      else if (e.key === "ArrowLeft") setIndex((i) => Math.max(i - 1, 0));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [STEPS.length]);

  return (
    <div
      role="dialog"
      aria-label="TickBit tour"
      className="animate-fade-up absolute inset-x-3 bottom-3 z-40 mx-auto max-w-[380px] rounded-2xl border border-line-strong bg-popover p-4 shadow-2xl"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-faint">
            {index + 1} of {STEPS.length}
          </p>
          <h2 key={index} className="animate-fade-up pt-0.5 text-[15px] font-semibold">
            {step.title}
          </h2>
        </div>
        <IconButton label="Close tour" size="sm" onClick={close}>
          <X size={13} />
        </IconButton>
      </div>
      <p key={`b${index}`} className="animate-fade-up pt-1.5 text-[12.5px] leading-relaxed text-muted">
        {step.body}
      </p>
      <div className="flex items-center gap-2 pt-3.5">
        <div className="flex flex-1 gap-1" aria-hidden>
          {STEPS.map((_, i) => (
            <span
              key={i}
              className={cn("h-1.5 rounded-full transition-[width,background-color] duration-200", i === index ? "w-4 bg-accent" : "w-1.5 bg-surface-3")}
            />
          ))}
        </div>
        {index > 0 && !last && (
          <Button size="sm" variant="ghost" onClick={() => setIndex(index - 1)}>
            Back
          </Button>
        )}
        <Button size="sm" variant="primary" onClick={last ? close : () => setIndex(index + 1)}>
          {last ? "Done" : index === 0 ? "Start" : "Next"}
        </Button>
      </div>
    </div>
  );
}
