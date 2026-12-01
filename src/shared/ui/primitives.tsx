import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { Check } from "lucide-react";
import { cn } from "@/shared/lib/cn";

type Variant = "primary" | "ghost" | "subtle" | "danger";

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md"; icon?: ReactNode }
>(function Button({ variant = "subtle", size = "md", icon, className, children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap",
        "transition-[background-color,color,transform,opacity] duration-150 active:scale-[0.97]",
        "disabled:opacity-40 disabled:pointer-events-none",
        size === "sm" ? "h-7 px-2.5 text-[12.5px]" : "h-8 px-3 text-[13px]",
        variant === "primary" && "bg-accent text-accent-fg hover:brightness-105",
        variant === "subtle" && "bg-surface-2 text-fg hover:bg-surface-3",
        variant === "ghost" && "text-muted hover:text-fg hover:bg-surface-2",
        variant === "danger" && "bg-danger/15 text-danger hover:bg-danger/25",
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
});

export const IconButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean; size?: "sm" | "md" }
>(function IconButton({ label, active, size = "md", className, children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex items-center justify-center rounded-lg transition-colors duration-150",
        size === "sm" ? "size-6" : "size-8",
        active ? "bg-surface-3 text-fg" : "text-muted hover:text-fg hover:bg-surface-2",
        "disabled:opacity-40 disabled:pointer-events-none",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
});

const fieldBase =
  "w-full rounded-lg bg-surface border border-line px-2.5 text-[13px] text-fg placeholder:text-faint " +
  "outline-none transition-colors focus:border-accent/60 focus:bg-surface-2";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return <input ref={ref} className={cn(fieldBase, "h-8", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...rest }, ref) {
    return <textarea ref={ref} className={cn(fieldBase, "py-2 resize-none leading-snug", className)} {...rest} />;
  },
);

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(fieldBase, "h-8 pr-6 appearance-auto", className)} {...rest}>
      {children}
    </select>
  );
}

export function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-[11.5px] font-medium tracking-wide text-muted uppercase">{label}</span>
      {children}
      {hint && <span className="text-[11.5px] text-faint">{hint}</span>}
    </label>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full transition-colors duration-200",
        checked ? "bg-accent" : "bg-surface-3",
        "disabled:opacity-40",
      )}
    >
      <span
        className={cn(
          "absolute size-3.5 rounded-full bg-white shadow transition-transform duration-200 ease-out-soft",
          checked ? "translate-x-[16px]" : "translate-x-[2px]",
        )}
      />
    </button>
  );
}

export function CheckCircle({ checked, onChange, color, label }: { checked: boolean; onChange: (v: boolean) => void; color?: string; label: string }) {
  return (
    <button
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cn(
        "group/check relative inline-flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px]",
        "transition-[background-color,border-color,transform] duration-200 active:scale-90",
        checked ? "border-transparent" : "border-line-strong hover:border-[var(--c)]",
      )}
      style={{ ["--c" as string]: color ?? "var(--accent)", backgroundColor: checked ? (color ?? "var(--accent)") : undefined }}
    >
      <Check
        size={11}
        strokeWidth={3.2}
        className={cn("text-[#141218] transition-[opacity,transform] duration-200", checked ? "opacity-100 scale-100" : "opacity-0 scale-50")}
      />
    </button>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cn("inline-flex rounded-lg bg-surface p-0.5 border border-line", className)}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-6 min-w-7 rounded-md px-2 text-[12px] font-medium transition-colors duration-150",
            o.value === value ? "bg-surface-3 text-fg shadow-sm" : "text-muted hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ProgressBar({ value, color, className }: { value: number; color?: string; className?: string }) {
  return (
    <div className={cn("h-1 w-full overflow-hidden rounded-full bg-surface-3", className)}>
      <div
        className="h-full rounded-full transition-[width] duration-500 ease-out-soft"
        style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%`, background: color ?? "var(--accent)" }}
      />
    </div>
  );
}

export function EmptyState({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center animate-fade-up">
      {icon && <div className="mb-1 text-faint">{icon}</div>}
      <p className="text-[13.5px] font-medium text-fg">{title}</p>
      {hint && <p className="max-w-[260px] text-[12.5px] text-muted">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-1 pb-1.5 pt-3">
      <h3 className="text-[11px] font-semibold tracking-[0.08em] text-faint uppercase">{children}</h3>
      {right}
    </div>
  );
}

/** Compact number input with − / + buttons. Clamps to [min, max] on commit. */
export function NumberStepper({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
}) {
  const clamp = (v: number) => Math.max(min, Math.min(max, Math.round(v)));
  return (
    <div className="inline-flex h-7 items-center rounded-lg border border-line bg-surface">
      <button aria-label="Decrease" className="h-full w-7 text-muted hover:text-fg disabled:opacity-30" disabled={value <= min} onClick={() => onChange(clamp(value - step))}>
        −
      </button>
      <input
        key={value}
        defaultValue={value}
        inputMode="numeric"
        onBlur={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n) && clamp(n) !== value) onChange(clamp(n));
          else e.target.value = String(value);
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className="w-10 bg-transparent text-center text-[12.5px] tabular-nums outline-none"
      />
      {suffix && <span className="pr-1 text-[11.5px] text-faint">{suffix}</span>}
      <button aria-label="Increase" className="h-full w-7 text-muted hover:text-fg disabled:opacity-30" disabled={value >= max} onClick={() => onChange(clamp(value + step))}>
        +
      </button>
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-line bg-surface px-1.5 py-px font-sans text-[11px] text-muted">{children}</kbd>
  );
}
