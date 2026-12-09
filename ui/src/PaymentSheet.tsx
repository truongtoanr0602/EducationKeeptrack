import { vnDateTime } from "./format-date";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ApiError } from "./api";
import {
  loadPayments,
  methodLabel,
  paymentStatus,
  type PaymentsReport,
  type Receipt,
} from "./payments-api";
import { money } from "./tuition-api";
import { amountInWords } from "./money-input";
import { formatDate, formatMonth } from "./format-date";
import { ReceiptForm } from "./ReceiptForm";
import {
  ReceiptAudit,
  ReceiptCorrectionForm,
  receiptStatuses,
} from "./ReceiptCorrection";
import { Popup } from "./ui/popup";
import { Loading } from "./ui/loading";
import { cn } from "./ui/cn";

// One student's money in one class, in one popup: how much is owed, how many times money came in, each receipt with
// its details, and Sửa / Huỷ for a receipt entered wrong. Every step stays inside the same popup (no popup over a
// popup), with a back button.

type View =
  | { kind: "list" }
  | { kind: "receive" }
  | { kind: "receipt"; id: string }
  | { kind: "correct"; id: string; mode: "cancel" | "replace" };

export function PaymentSheet({
  classId,
  studentId,
  studentName,
  context,
  month,
  canWrite,
  start = "list",
  onClose,
  onChanged,
  onDenied,
}: {
  classId: string;
  studentId: string;
  studentName: string;
  /** A short line under the title, e.g. the class name. */
  context?: string;
  month: string;
  canWrite: boolean;
  start?: "list" | "receive";
  onClose: () => void;
  /** Money changed: the screen behind should reload its figures. */
  onChanged: () => void;
  onDenied: (error: ApiError) => void;
}) {
  const [view, setView] = useState<View>({ kind: start });
  const [report, setReport] = useState<PaymentsReport | null>(null);
  const [error, setError] = useState("");
  const [locked, setLocked] = useState(false);
  const request = useRef(0);
  // Each step replaces the content, which removes the focused button. Without this, focus fell to <body>: a screen
  // reader lost its place and the first Escape went nowhere.
  const top = useRef<HTMLDivElement>(null);
  const viewKey = view.kind === "list" || view.kind === "receive" ? view.kind : `${view.kind}:${view.id}`;
  const firstView = useRef(true);
  useEffect(() => {
    if (firstView.current) {
      firstView.current = false;
      return;
    }
    top.current?.focus();
  }, [viewKey]);
  const load = useCallback(async () => {
    const current = ++request.current;
    setError("");
    try {
      const result = await loadPayments(classId, month);
      if (request.current === current) setReport(result);
    } catch (e) {
      if (request.current !== current) return;
      setError(e instanceof Error ? e.message : "Không thể tải công nợ.");
      if (e instanceof ApiError) onDenied(e);
    }
  }, [classId, month, onDenied]);
  useEffect(() => {
    void load();
  }, [load]);
  const changed = () => {
    void load();
    onChanged();
  };
  const student = report?.students.find((s) => s.studentId === studentId);
  const receipts = student?.receipts ?? [];
  const active = receipts.filter((r) => r.status === "active");
  const voided = receipts.length - active.length;
  const received = active.reduce((sum, r) => sum + BigInt(r.amountVnd), 0n);
  const ready = report?.status === "ready";
  const canCorrect =
    canWrite && (report?.status === "ready" || report?.status === "needs-review");
  const selected =
    view.kind === "receipt" || view.kind === "correct"
      ? receipts.find((r) => r.id === view.id)
      : undefined;
  const title =
    view.kind === "receive"
      ? `Nhận tiền học phí: ${studentName}`
      : view.kind === "correct"
        ? view.mode === "cancel"
          ? "Hủy khoản nhận tiền"
          : "Sửa khoản nhận tiền"
        : view.kind === "receipt"
          ? "Chi tiết khoản thu"
          : `Học phí: ${studentName}`;
  const back = (
    <button
      type="button"
      className="sheet-back"
      disabled={locked}
      onClick={() =>
        setView(
          view.kind === "correct"
            ? { kind: "receipt", id: view.id }
            : { kind: "list" },
        )
      }
    >
      <ChevronLeft size={18} aria-hidden="true" /> Quay lại
    </button>
  );
  return (
    <Popup
      open
      title={title}
      description={view.kind === "list" ? context : undefined}
      locked={locked}
      onOpenChange={(next) => !next && onClose()}
    >
      <div ref={top} tabIndex={-1} className="sheet-focus" />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!report && !error && <Loading />}
      {report && !student && (
        <p className="notice">Không tìm thấy học sinh trong lớp này.</p>
      )}
      {report && student && view.kind === "list" && (
        <div className="sheet-stack">
          <div className="pay-totals" role="group" aria-label="Tóm tắt học phí">
            <div>
              <span>Còn nợ</span>
              <strong>{money(student.totalDebtVnd)}</strong>
            </div>
            <div>
              <span>Đã thu</span>
              <strong>{money(received.toString())}</strong>
            </div>
            <div>
              <span>Số lần thu</span>
              <strong>{active.length} lần</strong>
              {voided > 0 && <small>{voided} đã huỷ hoặc sửa</small>}
            </div>
          </div>
          {student.unallocatedVnd !== "0" && (
            <p className="notice">
              Tiền trả trước chưa dùng: {money(student.unallocatedVnd)}
            </p>
          )}
          {!ready && (
            <p className="notice">
              {report.status === "needs-review"
                ? "Có tiền cần đối chiếu sau khi đổi học phí: chưa nhận tiền mới được, nhưng vẫn sửa hoặc huỷ được khoản đã ghi."
                : "Công nợ chưa đầy đủ (đang cập nhật hoặc thiếu đơn giá): chưa nhận tiền được."}
            </p>
          )}
          {canWrite && (
            <button
              type="button"
              className="primary"
              disabled={!ready}
              onClick={() => setView({ kind: "receive" })}
            >
              Ghi nhận tiền
            </button>
          )}
          <h3 className="sheet-heading">Các lần thu tiền</h3>
          {receipts.length === 0 ? (
            <p className="muted">Chưa ghi nhận lần thu nào.</p>
          ) : (
            <ul className="receipt-rows" aria-label="Các lần thu tiền">
              {receipts.map((receipt) => (
                <li key={receipt.id}>
                  <ReceiptRow
                    receipt={receipt}
                    onOpen={() => setView({ kind: "receipt", id: receipt.id })}
                  />
                </li>
              ))}
            </ul>
          )}
          {student.periods.length > 0 && (
            <details className="sheet-periods">
              <summary>Công nợ từng tháng</summary>
              <ul aria-label="Công nợ từng kỳ">
                {student.periods.map((period) => (
                  <li key={period.month}>
                    <span>
                      {formatMonth(period.month)} ·{" "}
                      {paymentStatus[period.status]}
                    </span>
                    <span>
                      Phí {money(period.feesVnd)} · còn{" "}
                      {money(period.debtVnd)}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {report && student && view.kind === "receive" && (
        <div className="sheet-stack">
          {back}
          <p className="muted">Còn nợ {money(student.totalDebtVnd)}</p>
          <ReceiptForm
            classId={classId}
            studentId={studentId}
            studentName={studentName}
            month={month}
            version={report.version}
            suggested={student.totalDebtVnd}
            canWrite={canWrite && ready}
            canReplay={canWrite}
            onDenied={onDenied}
            onLockChange={setLocked}
            onUndone={changed}
            onSaved={() => {
              setView({ kind: "list" });
              changed();
            }}
          />
        </div>
      )}
      {report && selected && view.kind === "receipt" && (
        <div className="sheet-stack">
          {back}
          <ReceiptDetail receipt={selected} />
          <ReceiptAudit receipt={selected} />
          {selected.status === "active" && canWrite && (
            <div className="form-actions">
              <button
                type="button"
                disabled={!canCorrect}
                onClick={() =>
                  setView({ kind: "correct", id: selected.id, mode: "replace" })
                }
              >
                Sửa khoản nhận tiền
              </button>
              <button
                type="button"
                className="danger-outline"
                disabled={!canCorrect}
                onClick={() =>
                  setView({ kind: "correct", id: selected.id, mode: "cancel" })
                }
              >
                Hủy khoản nhận tiền
              </button>
            </div>
          )}
        </div>
      )}
      {report && selected && view.kind === "correct" && (
        <div className="sheet-stack">
          {back}
          <ReceiptCorrectionForm
            key={`${selected.id}:${view.mode}`}
            receipt={selected}
            mode={view.mode}
            classId={classId}
            version={report.version}
            canWrite={canCorrect}
            canReplay={canWrite}
            onDenied={onDenied}
            onLockChange={setLocked}
            onBack={() => setView({ kind: "receipt", id: selected.id })}
            onSaved={() => {
              setView({ kind: "list" });
              changed();
            }}
          />
        </div>
      )}
    </Popup>
  );
}

function ReceiptRow({
  receipt,
  onOpen,
}: {
  receipt: Receipt;
  onOpen: () => void;
}) {
  const voided = receipt.status !== "active";
  return (
    <button
      type="button"
      className={cn("receipt-row", voided && "is-void")}
      onClick={onOpen}
    >
      <span className="receipt-row-main">
        <b>{formatDate(receipt.receivedOn)}</b>
        <small>
          {methodLabel(receipt.method)}
          {receipt.note && ` · ${receipt.note}`}
        </small>
      </span>
      <span className="receipt-row-side">
        <span className="receipt-row-amount">{money(receipt.amountVnd)}</span>
        {voided ? (
          <span className="chip chip-muted">
            {receiptStatuses[receipt.status]}
          </span>
        ) : (
          // Struck-through rows say their state; an active one says it only to a screen reader.
          <span className="sr-only">{receiptStatuses[receipt.status]}</span>
        )}
      </span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
}

function ReceiptDetail({ receipt }: { receipt: Receipt }) {
  const voided = receipt.status !== "active";
  return (
    <div className={cn("receipt-detail", voided && "is-void")}>
      <p className="receipt-detail-amount">{money(receipt.amountVnd)}</p>
      <p className="receipt-review-words">{amountInWords(receipt.amountVnd)}</p>
      <dl>
        <div>
          <dt>Trạng thái</dt>
          <dd>{receiptStatuses[receipt.status]}</dd>
        </div>
        <div>
          <dt>Ngày nhận</dt>
          <dd>{formatDate(receipt.receivedOn)}</dd>
        </div>
        <div>
          <dt>Hình thức</dt>
          <dd>{methodLabel(receipt.method)}</dd>
        </div>
        {receipt.note && (
          <div>
            <dt>Ghi chú</dt>
            <dd>{receipt.note}</dd>
          </div>
        )}
        <div>
          <dt>Ghi lúc</dt>
          <dd>{vnDateTime(receipt.recordedAt)}</dd>
        </div>
        <div>
          <dt>Trả cho</dt>
          <dd>
            {receipt.allocations.length === 0
              ? "Chưa phân bổ"
              : receipt.allocations
                  .map((a) => `${formatMonth(a.month)}: ${money(a.amountVnd)}`)
                  .join("; ")}
          </dd>
        </div>
        {receipt.unallocatedVnd !== "0" && (
          <div>
            <dt>Chưa phân bổ</dt>
            <dd>{money(receipt.unallocatedVnd)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
