import type { ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Maximize2, Minus, X } from "lucide-react";
import { cn } from "@/shared/lib/cn";

export const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.userAgent);

/**
 * Custom titlebar for frameless windows. The whole bar drags the window;
 * window controls follow platform conventions (left on macOS, right elsewhere).
 */
export function Titlebar({
  title,
  left,
  right,
  onClose,
  maximizable = false,
  className,
}: {
  title?: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  onClose: () => void;
  maximizable?: boolean;
  className?: string;
}) {
  const win = getCurrentWindow();
  const controls = isMac ? (
    <div className="flex items-center gap-2 pl-1 pr-2" data-no-drag>
      <button aria-label="Close" onClick={onClose} className="size-3 rounded-full bg-[#ff5f57] hover:brightness-90" />
      <button aria-label="Minimize" onClick={() => void win.minimize()} className="size-3 rounded-full bg-[#febc2e] hover:brightness-90" />
      {maximizable && (
        <button aria-label="Zoom" onClick={() => void win.toggleMaximize()} className="size-3 rounded-full bg-[#28c840] hover:brightness-90" />
      )}
    </div>
  ) : (
    <div className="flex items-center" data-no-drag>
      <WinButton label="Minimize" onClick={() => void win.minimize()}>
        <Minus size={14} />
      </WinButton>
      {maximizable && (
        <WinButton label="Maximize" onClick={() => void win.toggleMaximize()}>
          <Maximize2 size={12} />
        </WinButton>
      )}
      <WinButton label="Close" onClick={onClose} danger>
        <X size={15} />
      </WinButton>
    </div>
  );

  return (
    <header
      className={cn("flex h-10 shrink-0 items-center gap-2 px-2", className)}
      onPointerDown={(e) => {
        const target = e.target as HTMLElement;
        if (e.button !== 0 || target.closest("button,input,select,textarea,a,[data-no-drag]")) return;
        if (e.detail === 2 && maximizable) void win.toggleMaximize();
        else void win.startDragging();
      }}
    >
      {isMac && controls}
      {left}
      <div className="min-w-0 flex-1 truncate font-display text-[13px] font-semibold text-fg">{title}</div>
      {right}
      {!isMac && controls}
    </header>
  );
}

function WinButton({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "flex h-7 w-8 items-center justify-center rounded-md text-muted transition-colors",
        danger ? "hover:bg-danger hover:text-white" : "hover:bg-surface-2 hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

/** Invisible edge handles for resizing frameless windows. */
export function ResizeHandles() {
  const win = getCurrentWindow();
  const edges = [
    ["North", "top-0 inset-x-3 h-1.5 cursor-n-resize"],
    ["South", "bottom-0 inset-x-3 h-1.5 cursor-s-resize"],
    ["West", "left-0 inset-y-3 w-1.5 cursor-w-resize"],
    ["East", "right-0 inset-y-3 w-1.5 cursor-e-resize"],
    ["NorthWest", "top-0 left-0 size-3 cursor-nw-resize"],
    ["NorthEast", "top-0 right-0 size-3 cursor-ne-resize"],
    ["SouthWest", "bottom-0 left-0 size-3 cursor-sw-resize"],
    ["SouthEast", "bottom-0 right-0 size-3 cursor-se-resize"],
  ] as const;
  return (
    <>
      {edges.map(([dir, cls]) => (
        <div
          key={dir}
          className={cn("fixed z-[70]", cls)}
          onPointerDown={(e) => {
            if (e.button === 0) void win.startResizeDragging(dir);
          }}
        />
      ))}
    </>
  );
}
