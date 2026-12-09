import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { formatMonth, shiftMonth } from "../format-date";

/**
 * `[‹] Tháng 12/2026 [›]`: the month a screen shows. The arrows step one month; the middle button opens a year with
 * twelve months to jump further. Replaces <input type="month">, which a browser in English shows as "December 2026"
 * and which a phone opens as a wheel.
 */
export function MonthStepper({
  label,
  value,
  onChange,
  disabled,
  className,
}: {
  /** What the month is for, read before the month: "Tháng học phí". */
  label: string;
  value: string;
  onChange: (month: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number(value.slice(0, 4)));
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useId();

  useEffect(() => {
    if (!open) return;
    setYear(Number(value.slice(0, 4)));
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    root.current?.addEventListener("keydown", escape);
    const node = root.current;
    root.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
    return () => {
      document.removeEventListener("pointerdown", outside);
      node?.removeEventListener("keydown", escape);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (next: string) => {
    setOpen(false);
    toggle.current?.focus();
    if (next !== value) onChange(next);
  };
  const current = `${String(year).padStart(4, "0")}-`;

  return (
    <div ref={root} className={`month-stepper${className ? ` ${className}` : ""}`} role="group" aria-label={label}>
      <button
        type="button"
        className="icon-button"
        aria-label="Tháng trước"
        disabled={disabled}
        onClick={() => onChange(shiftMonth(value, -1))}
      >
        <ChevronLeft size={20} aria-hidden="true" />
      </button>
      <button
        ref={toggle}
        type="button"
        className="month-stepper-value"
        aria-label={`${label}: tháng ${formatMonth(value)}. Chọn tháng khác`}
        aria-expanded={open}
        aria-controls={panel}
        disabled={disabled}
        onClick={() => setOpen(!open)}
      >
        Tháng {formatMonth(value)}
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Tháng sau"
        disabled={disabled}
        onClick={() => onChange(shiftMonth(value, 1))}
      >
        <ChevronRight size={20} aria-hidden="true" />
      </button>
      {open && (
        <div id={panel} className="month-panel" role="group" aria-label={`Chọn tháng năm ${year}`}>
          <div className="month-panel-year">
            <button type="button" className="icon-button" aria-label="Năm trước" onClick={() => setYear(year - 1)}>
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <strong aria-live="polite">{year}</strong>
            <button type="button" className="icon-button" aria-label="Năm sau" onClick={() => setYear(year + 1)}>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
          </div>
          <div className="month-panel-grid">
            {Array.from({ length: 12 }, (_, i) => {
              const m = `${current}${String(i + 1).padStart(2, "0")}`;
              return (
                <button
                  key={m}
                  type="button"
                  aria-label={`Tháng ${formatMonth(m)}`}
                  aria-pressed={m === value}
                  onClick={() => pick(m)}
                >
                  Th{i + 1}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
