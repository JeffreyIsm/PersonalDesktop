import { useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "@/shared/lib/cn";

interface DragState {
  id: string;
  from: number;
  to: number;
  start: number;
  delta: number;
  sizes: number[];
}

/**
 * Pointer-driven reorderable list (vertical or horizontal). Items render a
 * handle via `renderItem(item, handleProps)`; neighbours slide out of the way.
 */
export function SortableList<T extends { id: string }>({
  items,
  onReorder,
  renderItem,
  axis = "y",
  gap = 4,
  className,
}: {
  items: T[];
  onReorder: (ids: string[]) => void;
  renderItem: (item: T, handle: { onPointerDown: (e: ReactPointerEvent) => void; dragging: boolean }) => ReactNode;
  axis?: "x" | "y";
  gap?: number;
  className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  const begin = (e: ReactPointerEvent, index: number, id: string) => {
    if (e.button !== 0 || !container.current) return;
    e.preventDefault();
    const children = Array.from(container.current.children) as HTMLElement[];
    const sizes = children.map((c) => (axis === "y" ? c.offsetHeight : c.offsetWidth) + gap);
    const start = axis === "y" ? e.clientY : e.clientX;
    let state: DragState = { id, from: index, to: index, start, delta: 0, sizes };
    setDrag(state);

    const move = (ev: PointerEvent) => {
      const delta = (axis === "y" ? ev.clientY : ev.clientX) - start;
      let to = index;
      let acc = 0;
      if (delta > 0) {
        for (let i = index + 1; i < sizes.length; i++) {
          acc += sizes[i]!;
          if (delta > acc - sizes[i]! / 2) to = i;
        }
      } else {
        for (let i = index - 1; i >= 0; i--) {
          acc += sizes[i]!;
          if (-delta > acc - sizes[i]! / 2) to = i;
        }
      }
      state = { ...state, delta, to };
      setDrag(state);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setDrag(null);
      if (state.to !== state.from) {
        const ids = items.map((i) => i.id);
        const [moved] = ids.splice(state.from, 1);
        ids.splice(state.to, 0, moved!);
        onReorder(ids);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const offsetFor = (index: number): number => {
    if (!drag) return 0;
    if (index === drag.from) return drag.delta;
    const size = drag.sizes[drag.from] ?? 0;
    if (drag.from < drag.to && index > drag.from && index <= drag.to) return -size;
    if (drag.from > drag.to && index < drag.from && index >= drag.to) return size;
    return 0;
  };

  return (
    <div
      ref={container}
      className={cn("flex", axis === "y" ? "flex-col" : "flex-row", className)}
      style={{ gap }}
    >
      {items.map((item, i) => {
        const dragging = drag?.id === item.id;
        const offset = offsetFor(i);
        return (
          <div
            key={item.id}
            className={cn(dragging ? "relative z-10" : "transition-transform duration-200 ease-out-soft")}
            style={{
              transform: offset ? (axis === "y" ? `translateY(${offset}px)` : `translateX(${offset}px)`) : undefined,
            }}
          >
            {renderItem(item, { onPointerDown: (e) => begin(e, i, item.id), dragging })}
          </div>
        );
      })}
    </div>
  );
}
