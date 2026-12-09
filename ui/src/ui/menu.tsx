import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "./cn";

// A small menu for secondary actions (design decisions 2026-12-09, Q7 and Q11): "⋯" on a class header, or the other
// ways next to one primary button ("Thêm học sinh" ▾ Dán danh sách · Chọn học sinh đã có).
// Built on <details>, so it opens and closes without script; script only closes it on Escape, on a click outside and
// after an item is chosen. The trigger is a <summary> (a button to assistive technology) with its own name.

export function Menu({
  label,
  trigger,
  className,
  align = "end",
  children,
}: {
  /** The trigger's accessible name, e.g. "Thêm cho lớp này". */
  label: string;
  /** What the trigger shows: an icon, or a text with a chevron. */
  trigger: ReactNode;
  className?: string;
  align?: "start" | "end";
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      const menu = ref.current;
      if (!menu?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        menu.open = false;
        menu.querySelector("summary")?.focus();
        event.stopPropagation();
        return;
      }
      if (!menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close, true);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close, true);
    };
  }, []);
  return (
    <details ref={ref} className={cn("menu", className)}>
      <summary aria-label={label} title={label}>
        {trigger}
      </summary>
      <div
        className={cn("menu-panel", align === "start" && "menu-start")}
        onClick={(e) => {
          // Choosing an item (a link or a button) closes the menu.
          if ((e.target as HTMLElement).closest("a, button") && ref.current) ref.current.open = false;
        }}
      >
        {children}
      </div>
    </details>
  );
}
