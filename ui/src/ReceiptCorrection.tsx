import { vnDateTime } from "./format-date";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { MoneyField } from "./ui/money-field";
import { notify } from "./ui/notify";
import { api, ApiError } from "./api";
import { money } from "./tuition-api";
import {
  methodLabel,
  paymentMethods,
  type PaymentMethod,
  type Receipt,
  type ReceiptState,
} from "./payments-api";
import {
  apiFieldErrors,
  useFieldErrors,
  type FieldErrors,
} from "./ui/field-errors";
import { formatDate, formatMonth } from "./format-date";

type Command = {
  action: "cancel" | "replace";
  reason: string;
  idempotencyKey: string;
  version: number;
  amountVnd?: string;
  receivedOn?: string;
  note?: string;
  method?: PaymentMethod;
};
export const receiptStatuses = {
  active: "Có hiệu lực",
  cancelled: "Đã hủy",
  replaced: "Đã thay thế",
};
function describe(state: ReceiptState) {
  return `${receiptStatuses[state.status]} · ${formatDate(state.receivedOn)} · ${money(state.amountVnd)} · ${methodLabel(state.method)}${state.note ? ` · ${state.note}` : ""} · Phân bổ: ${state.allocations.map((a) => `${formatMonth(a.month)}: ${money(a.amountVnd)}`).join("; ") || "Chưa phân bổ"} · Chưa phân bổ: ${money(state.unallocatedVnd)}`;
}

/** Who changed a receipt, when and why, with the before/after of every receipt the change re-allocated. */
export function ReceiptAudit({ receipt }: { receipt: Receipt }) {
  const [history, setHistory] = useState(false);
  const correction = receipt.correction;
  if (!correction) return null;
  return (
    <div className="receipt-audit">
      <p>
        <b>Lý do:</b> {correction.reason}
      </p>
      <p>
        Sửa lúc {vnDateTime(correction.recordedAt)}
        {correction.replacementId && " · đã tạo khoản thay thế"}
      </p>
      <button
        type="button"
        onClick={() => setHistory(!history)}
        aria-expanded={history}
      >
        Xem trước/sau
      </button>
      {history && (
        <div className="tuition-table-wrap" tabIndex={0}>
          <table aria-label="Đối chiếu trước/sau">
            <thead>
              <tr>
                <th>Trước</th>
                <th>Sau · phiên bản {correction.changes.version}</th>
              </tr>
            </thead>
            <tbody>
              {correction.changes.after.map((after) => {
                const before = correction.changes.before.find(
                  (x) => x.id === after.id,
                );
                return (
                  <tr key={after.id}>
                    <td>{before ? describe(before) : "Chưa có"}</td>
                    <td>{describe(after)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/**
 * Fix or cancel one receipt. A reason is required; the original receipt is kept (struck through) and a fix creates a
 * replacement, so the history shows what was entered and what it became.
 */
export function ReceiptCorrectionForm({
  receipt,
  mode,
  classId,
  version,
  canWrite,
  canReplay,
  onSaved,
  onDenied,
  onBack,
  onLockChange,
}: {
  receipt: Receipt;
  mode: "cancel" | "replace";
  classId: string;
  version: number;
  canWrite: boolean;
  canReplay: boolean;
  onSaved: () => void;
  onDenied: (error: ApiError) => void;
  onBack: () => void;
  onLockChange?: (locked: boolean) => void;
}) {
  const [amount, setAmount] = useState(receipt.amountVnd);
  const [date, setDate] = useState(receipt.receivedOn);
  const [note, setNote] = useState(receipt.note ?? "");
  const [method, setMethod] = useState<PaymentMethod | null>(
    receipt.method ?? null,
  );
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const fields = useFieldErrors();
  const pending = useRef<Command | null>(null);
  const submitting = useRef(false);
  useEffect(() => {
    onLockChange?.(busy || uncertain);
    return () => onLockChange?.(false);
  }, [busy, uncertain, onLockChange]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (submitting.current || !(canWrite || (uncertain && canReplay))) return;
    setError("");
    fields.clear();
    if (!pending.current) {
      const invalid: FieldErrors = {};
      if (!reason.trim()) invalid.reason = "Nhập lý do sửa hoặc hủy.";
      if (mode === "replace") {
        if (!/^\d{1,18}$/.test(amount) || BigInt(amount) <= 0n)
          invalid.amount = "Nhập số tiền là số nguyên đồng dương.";
        if (!date) invalid.date = "Chọn ngày thực nhận.";
      }
      if (Object.keys(invalid).length > 0) {
        fields.show(invalid, form);
        setError(
          invalid.reason
            ? "Vui lòng nhập lý do sửa/hủy."
            : "Nhập số nguyên đồng dương và ngày thực nhận.",
        );
        return;
      }
      pending.current = {
        action: mode,
        reason,
        idempotencyKey: crypto.randomUUID(),
        version,
        ...(mode === "replace"
          ? {
              amountVnd: amount,
              receivedOn: date,
              note,
              ...(method ? { method } : {}),
            }
          : {}),
      };
    }
    submitting.current = true;
    setBusy(true);
    try {
      await api(
        `/billing/classes/${classId}/payments/${receipt.id}/corrections`,
        "POST",
        pending.current,
      );
      pending.current = null;
      setUncertain(false);
      notify.success(
        mode === "cancel"
          ? `Đã huỷ khoản ${money(receipt.amountVnd)}.`
          : `Đã sửa khoản ${money(receipt.amountVnd)} thành ${money(amount)}.`,
      );
      onSaved();
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) {
        pending.current = null;
        setUncertain(false);
        fields.show(
          apiFieldErrors(e, {
            reason: "reason",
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
          "Kết quả lưu chưa rõ. Thử lại sửa/hủy để đối chiếu, tránh xử lý hai lần.",
        );
      }
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const locked = busy || uncertain;
  return (
    <form
      className="roster-form"
      aria-label="Sửa hoặc hủy khoản nhận tiền"
      onSubmit={submit}
      noValidate
      aria-busy={busy}
    >
      <p className="notice">
        {mode === "cancel"
          ? `Huỷ khoản ${money(receipt.amountVnd)} ngày ${formatDate(receipt.receivedOn)} và khôi phục công nợ. Thao tác này không hoàn tiền; khoản bị huỷ vẫn hiện trong lịch sử.`
          : "Khoản cũ được giữ lại (gạch ngang) và một khoản thay thế được tạo với số liệu đúng."}
      </p>
      {mode === "replace" && (
        <>
          <MoneyField
            label="Số tiền thay thế (đồng)"
            value={amount}
            disabled={locked}
            maxDigits={18}
            onChange={setAmount}
            inputProps={fields.props("amount")}
            error={fields.message("amount")}
          />
          <fieldset className="segmented" disabled={locked}>
            <legend>Hình thức nhận</legend>
            <div className="segmented-track">
              {paymentMethods.map((m) => (
                <label key={m.value}>
                  <input
                    type="radio"
                    name="correction-method"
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
            Ngày thực nhận thay thế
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
            Ghi chú thay thế
            <textarea
              maxLength={1000}
              value={note}
              disabled={locked}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </>
      )}
      <label className="field">
        Lý do sửa/hủy
        <textarea
          maxLength={1000}
          value={reason}
          disabled={locked}
          placeholder={
            mode === "cancel" ? "Ví dụ: ghi trùng" : "Ví dụ: nhập nhầm số tiền"
          }
          onChange={(e) => setReason(e.target.value)}
          {...fields.props("reason")}
        />
      </label>
      {fields.message("reason")}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="form-actions">
        <button
          className={mode === "cancel" ? "primary danger" : "primary"}
          disabled={busy || !(canWrite || (uncertain && canReplay))}
        >
          {busy
            ? "Đang lưu…"
            : uncertain
              ? "Thử lại sửa/hủy"
              : mode === "cancel"
                ? "Xác nhận hủy khoản nhận tiền"
                : "Lưu sửa khoản nhận tiền"}
        </button>
        <button type="button" disabled={locked} onClick={onBack}>
          Quay lại
        </button>
      </div>
    </form>
  );
}
