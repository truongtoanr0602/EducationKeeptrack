import {
  useId,
  useLayoutEffect,
  useRef,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import {
  amountInWords,
  caretAfterDigits,
  digitsOf,
  groupDigits,
} from "../money-input";
import { cn } from "./cn";

export type MoneyQuick = { label: string; value: (current: string) => string };

/** "+100k"-style chip: adds `step` đồng to what is typed. */
export const addMoney = (label: string, step: number): MoneyQuick => ({
  label,
  value: (current) => String(BigInt(current || "0") + BigInt(step)),
});

type Props = {
  label: ReactNode;
  /** Digits only, e.g. "1500000"; the field shows "1.500.000". */
  value: string;
  onChange: (digits: string) => void;
  disabled?: boolean;
  id?: string;
  /** Longest number of digits accepted (default 15: under a million billion đồng). */
  maxDigits?: number;
  /** Chips under the field, e.g. "Đủ số nợ", +100k. */
  quick?: MoneyQuick[];
  /** Soft limit: above it a warning shows under the field, but the value is kept (never blocked). */
  softMax?: { value: string; message: (max: string) => string };
  /** Hint under the field (after the amount in words). */
  hint?: ReactNode;
  /** Validation message element from useFieldErrors().message(...). */
  error?: ReactNode;
  /** Props from useFieldErrors().props(...) (aria-invalid, aria-describedby) and any other input attribute. */
  inputProps?: Omit<
    InputHTMLAttributes<HTMLInputElement>,
    "value" | "onChange" | "disabled" | "id"
  >;
  className?: string;
};

// The shared money field (design-system MASTER §8). The label holds only its own text, so the field keeps its
// accessible name; the amount in words, the warning and the hint are tied to the input with aria-describedby.
export function MoneyField({
  label,
  value,
  onChange,
  disabled,
  id,
  maxDigits = 15,
  quick,
  softMax,
  hint,
  error,
  inputProps,
  className,
}: Props) {
  const auto = useId();
  const inputId = id ?? `${auto}money`;
  const wordsId = `${auto}words`;
  const warnId = `${auto}warn`;
  const hintId = `${auto}hint`;
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const shown = groupDigits(value);
  // After a keystroke the grouped text changes length; put the caret back after the same digits.
  useLayoutEffect(() => {
    const el = input.current;
    if (el && caret.current !== null && document.activeElement === el) {
      const at = caretAfterDigits(shown, caret.current);
      el.setSelectionRange(at, at);
    }
    caret.current = null;
  }, [shown]);
  const over =
    softMax && value && softMax.value !== "" && BigInt(value) > BigInt(softMax.value);
  const words = amountInWords(value);
  const describedBy = [
    inputProps?.["aria-describedby"],
    words ? wordsId : undefined,
    over ? warnId : undefined,
    hint ? hintId : undefined,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={cn("field money-field", className)}>
      <label htmlFor={inputId}>{label}</label>
      <div className="money-box">
        <input
          {...inputProps}
          ref={input}
          id={inputId}
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="done"
          value={shown}
          disabled={disabled}
          aria-describedby={describedBy || undefined}
          onChange={(e) => {
            const typed = e.target.value;
            const at = e.target.selectionStart ?? typed.length;
            caret.current = typed.slice(0, at).replace(/\D/g, "").length;
            onChange(digitsOf(typed, maxDigits));
          }}
        />
        <span className="money-unit" aria-hidden="true">
          đ
        </span>
      </div>
      {error}
      {words && (
        <small id={wordsId} className="money-words">
          {words}
        </small>
      )}
      {over && softMax && (
        <small id={warnId} className="money-warning">
          {softMax.message(groupDigits(softMax.value))}
        </small>
      )}
      {hint && (
        <small id={hintId} className="hint">
          {hint}
        </small>
      )}
      {quick && quick.length > 0 && (
        <div className="money-quick" role="group" aria-label="Chọn nhanh số tiền">
          {quick.map((q) => (
            <button
              key={q.label}
              type="button"
              disabled={disabled}
              onClick={() => onChange(digitsOf(q.value(value), maxDigits))}
            >
              {q.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
