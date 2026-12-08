import { paymentMethods, type PaymentMethod } from "./payments-api";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  bulkKey,
  recordBulk,
  type BulkItem,
  type BulkStatus,
} from "./bulk-receipts";
import { today } from "./roster-api";
import { money } from "./tuition-api";
import { Popup } from "./ui/popup";
import { formatDate } from "./format-date";

const statusText: Record<BulkStatus["kind"], string> = {
  waiting: "Chờ ghi",
  working: "Đang ghi…",
  done: "Đã ghi nhận",
  skipped: "Bỏ qua",
  uncertain: "Chưa rõ",
};

// "Ghi nhận đã thu" for the students ticked on Hóa đơn: each is recorded as paid in full, one after another.
export function BulkReceipt({
  month,
  items,
  onClose,
}: {
  month: string;
  items: BulkItem[];
  /** Called when the popup closes; `paid` lists the students recorded, so the caller can untick and reload. */
  onClose: (paid: string[]) => void;
}) {
  const [receivedOn, setReceivedOn] = useState(today);
  const [note, setNote] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [status, setStatus] = useState<Record<string, BulkStatus>>({});
  const [running, setRunning] = useState(false);
  const [stopped, setStopped] = useState(false);
  const keys = useRef(new Map<string, string>());
  const total = items.reduce((sum, x) => sum + BigInt(x.totalDebtVnd), 0n);
  const done = items.filter((x) => status[bulkKey(x)]?.kind === "done");
  const finished =
    !running && !stopped && items.every((x) => status[bulkKey(x)]);
  const pending = items.filter(
    (x) => !["done", "skipped"].includes(status[bulkKey(x)]?.kind ?? ""),
  );

  async function start() {
    if (!receivedOn) return;
    setRunning(true);
    setStopped(false);
    const ok = await recordBulk(pending, {
      month,
      receivedOn,
      note,
      method,
      keys: keys.current,
      onStatus: (key, value) => setStatus((s) => ({ ...s, [key]: value })),
    });
    setRunning(false);
    setStopped(!ok);
    if (ok) toast.success("Đã xử lý xong các khoản thu đã chọn.");
  }

  // While a receipt may have been written but not confirmed, the popup stays: closing would drop the keys.
  const locked = running || stopped;
  return (
    <Popup
      open
      onOpenChange={(next) => {
        if (!next) onClose(done.map(bulkKey));
      }}
      title={`Ghi nhận đã thu đủ: ${items.length} học sinh`}
      description={`Tổng ${money(total.toString())} · mỗi em ghi đúng số còn nợ`}
      locked={locked}
    >
      <form
        className="roster-form bulk-receipt"
        aria-label="Ghi nhận đã thu hàng loạt"
        aria-busy={running}
        onSubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        <label className="field">
          Ngày nhận tiền
          <input
            type="date"
            required
            value={receivedOn}
            disabled={running || done.length > 0}
            onChange={(e) => setReceivedOn(e.target.value)}
          />
        </label>
        <fieldset
          className="segmented"
          // Fixed once anything was sent: a retry must resend the same request.
          disabled={running || stopped || done.length > 0}
        >
          <legend>Hình thức nhận</legend>
          <div className="segmented-track">
            {paymentMethods.map((m) => (
              <label key={m.value}>
                <input
                  type="radio"
                  name="bulk-method"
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
          Ghi chú chung (không bắt buộc)
          <input
            maxLength={1000}
            value={note}
            disabled={running || done.length > 0}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <ul className="bulk-list" aria-label="Học sinh được ghi nhận">
          {items.map((x) => {
            const s = status[bulkKey(x)] ?? { kind: "waiting" as const };
            return (
              <li key={bulkKey(x)} data-status={s.kind}>
                <span className="bulk-who">
                  <strong>{x.name}</strong>
                  <small>{x.className}</small>
                </span>
                <span className="bulk-amount">{money(x.totalDebtVnd)}</span>
                <span className="bulk-status">
                  {statusText[s.kind]}
                  {"reason" in s && <small>{s.reason}</small>}
                </span>
              </li>
            );
          })}
        </ul>
        {stopped && (
          <p role="alert" className="error">
            Dừng ở một khoản chưa rõ kết quả. Bấm "Thử lại" để đối chiếu và ghi
            tiếp; khoản đã ghi sẽ không bị ghi trùng.
          </p>
        )}
        {finished && (
          <p role="status" className="notice success">
            Đã ghi nhận {done.length}/{items.length} học sinh, ngày nhận{" "}
            {formatDate(receivedOn)}.
          </p>
        )}
        {finished ? (
          <button
            type="button"
            className="primary"
            onClick={() => onClose(done.map(bulkKey))}
          >
            Xong
          </button>
        ) : (
          <button className="primary" disabled={running || !receivedOn}>
            {running
              ? "Đang ghi nhận…"
              : stopped
                ? "Thử lại"
                : `Ghi nhận ${pending.length} khoản thu`}
          </button>
        )}
      </form>
    </Popup>
  );
}
