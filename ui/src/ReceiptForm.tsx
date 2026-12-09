import { useEffect, useRef, useState, type FormEvent } from "react";
import { addMoney, MoneyField } from "./ui/money-field";
import { api, ApiError } from "./api";
import { today } from "./roster-api";
import {
  methodLabel,
  paymentMethods,
  undoReceipt,
  type PaymentMethod,
  type Receipt,
  type ReceiptDraft,
} from "./payments-api";
import { amountInWords } from "./money-input";
import { money } from "./tuition-api";
import { formatDate } from "./format-date";
import { notify } from "./ui/notify";
import {
  apiFieldErrors,
  useFieldErrors,
  type FieldErrors,
} from "./ui/field-errors";

// Recording money is the step a teacher most often gets wrong (one zero too many), so it has two steps: fill in, then
// read it back (amount in words, student, method) before anything is saved. After saving, the toast offers Hoàn tác
// for 10 seconds; later, the receipt can still be fixed or cancelled from the payment history with a reason.
export function ReceiptForm({
  classId,
  studentId,
  studentName,
  month,
  onUndone,
  version,
  canWrite,
  canReplay,
  suggested,
  onLockChange,
  onSaved,
  onDenied,
}: {
  classId: string;
  studentId: string;
  /** Named in the review step and the toast. */
  studentName: string;
  /** Any month of the class: the undo reads the class's current version through it. */
  month: string;
  /** Called after Hoàn tác cancelled the receipt, to reload what shows it. */
  onUndone?: () => void;
  version: number;
  canWrite: boolean;
  canReplay: boolean;
  suggested?: string;
  // Tells a popup around the form when it must not be closed (a request may already have committed).
  onLockChange?: (locked: boolean) => void;
  onSaved: (receipt: Receipt) => void;
  onDenied: (error: ApiError) => void;
}) {
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [reviewing, setReviewing] = useState(false);
  // Start from the debt when there is one; never from "0", which would read "Không đồng".
  const [amount, setAmount] = useState(
    suggested && suggested !== "0" ? suggested : "",
  );
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const fields = useFieldErrors();
  // Keep the exact request after a transport/server failure: it may already have committed.
  const pending = useRef<ReceiptDraft | null>(null);
  const submitting = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (submitting.current || !(canWrite || (uncertain && canReplay))) return;
    // A retry after an unclear answer resends the same request: no second review.
    if (!pending.current && !reviewing) {
      if (!validate(form)) return;
      setError("");
      setReviewing(true);
      return;
    }
    setError("");
    fields.clear();
    pending.current ??= {
      studentId,
      amountVnd: amount,
      receivedOn: date,
      note,
      idempotencyKey: crypto.randomUUID(),
      version,
      method,
    };
    submitting.current = true;
    setBusy(true);
    try {
      const receipt = await api<Receipt>(
        `/billing/classes/${classId}/payments`,
        "POST",
        pending.current,
      );
      pending.current = null;
      setUncertain(false);
      setReviewing(false);
      setAmount("");
      setNote("");
      const amountText = money(receipt.amountVnd);
      notify.success(`Đã ghi ${amountText} cho ${studentName}.`, {
        description: `${methodLabel(receipt.method)} · ngày ${formatDate(receipt.receivedOn)}`,
        undo: async () => {
          await undoReceipt(classId, receipt.id, month);
          onUndone?.();
        },
        undone: `Đã huỷ khoản ${amountText} của ${studentName}.`,
      });
      onSaved(receipt);
    } catch (e) {
      // Back to the fields, so the error sits next to what has to change (or the locked retry).
      setReviewing(false);
      if (e instanceof ApiError && e.status < 500) {
        pending.current = null;
        setUncertain(false);
        fields.show(
          apiFieldErrors(e, {
            amountVnd: "amount",
            receivedOn: "date",
          }),
          form,
        );
        setError(
          Object.values(e.errors ?? {})
            .flat()
            .join(" ") || e.message,
        );
        onDenied(e);
      } else {
        setUncertain(true);
        setError(
          "Kết quả lưu chưa rõ. Thử lại khoản nhận tiền này để đối chiếu, tránh ghi trùng.",
        );
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  function validate(form: HTMLFormElement) {
    fields.clear();
    const invalid: FieldErrors = {};
    if (!/^\d{1,18}$/.test(amount) || BigInt(amount) <= 0n)
      invalid.amount = "Nhập số tiền là số nguyên đồng dương, tối đa 18 chữ số.";
    if (!date) invalid.date = "Chọn ngày nhận tiền.";
    if (Object.keys(invalid).length === 0) return true;
    fields.show(invalid, form);
    setError("Nhập ngày nhận và số nguyên đồng dương, tối đa 18 chữ số.");
    return false;
  }
  const locked = busy || uncertain;
  useEffect(() => {
    onLockChange?.(busy || uncertain);
    return () => onLockChange?.(false);
  }, [busy, uncertain, onLockChange]);
  return (
    <form
      className="roster-form"
      aria-label="Ghi nhận tiền"
      onSubmit={submit}
      noValidate
      aria-busy={busy}
    >
      {reviewing ? (
        <div className="receipt-review" aria-live="polite">
          <p className="receipt-review-lead">Kiểm tra lại trước khi ghi nhận</p>
          <p className="receipt-review-amount">{money(amount)}</p>
          <p className="receipt-review-words">{amountInWords(amount)}</p>
          <dl>
            <div>
              <dt>Học sinh</dt>
              <dd>{studentName}</dd>
            </div>
            <div>
              <dt>Ngày nhận</dt>
              <dd>{formatDate(date)}</dd>
            </div>
            <div>
              <dt>Hình thức</dt>
              <dd>{methodLabel(method)}</dd>
            </div>
            {note.trim() && (
              <div>
                <dt>Ghi chú</dt>
                <dd>{note.trim()}</dd>
              </div>
            )}
          </dl>
        </div>
      ) : (
        <>
      <MoneyField
        label="Số tiền nhận (đồng)"
        value={amount}
        disabled={locked}
        maxDigits={18}
        onChange={setAmount}
        inputProps={fields.props("amount")}
        error={fields.message("amount")}
        quick={[
          ...(suggested && suggested !== "0"
            ? [{ label: "Đủ số nợ", value: () => suggested }]
            : []),
          addMoney("+100k", 100_000),
          addMoney("+500k", 500_000),
        ]}
        softMax={
          suggested && suggested !== "0"
            ? {
                value: suggested,
                message: (max) =>
                  `Lớn hơn số còn nợ (${max} đ). Kiểm tra lại nếu không phải trả trước.`,
              }
            : undefined
        }
      />
      <fieldset className="segmented" disabled={locked}>
        <legend>Hình thức nhận</legend>
        <div className="segmented-track">
          {paymentMethods.map((m) => (
            <label key={m.value}>
              <input
                type="radio"
                name="receipt-method"
                value={m.value}
                checked={method === m.value}
                onChange={() => setMethod(m.value)}
              />
              <span>{m.label}</span>
            </label>
          ))}
        </div>
        </fieldset>
      <label className="field">
        Ngày nhận tiền
        <input
          type="date"
          value={date}
          disabled={locked}
          onChange={(e) => setDate(e.target.value)}
          {...fields.props("date")}
        />
      </label>
      {fields.message("date")}
      <label className="field">
        Ghi chú nhận tiền
        <textarea
          maxLength={1000}
          value={note}
          disabled={locked}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button
          className="primary"
          disabled={busy || !(canWrite || (uncertain && canReplay))}
        >
          {busy
            ? "Đang ghi nhận…"
            : uncertain
              ? "Thử lại khoản nhận tiền"
              : reviewing
                ? "Xác nhận ghi nhận"
                : "Ghi nhận tiền"}
        </button>
        {reviewing && !busy && (
          <button type="button" onClick={() => setReviewing(false)}>
            Sửa lại
          </button>
        )}
      </div>
    </form>
  );
}
