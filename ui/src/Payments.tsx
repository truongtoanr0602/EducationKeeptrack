import { useRefreshOnReturn } from "./ui/use-refresh-on-return";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { money } from "./tuition-api";
import { paymentStatus, type PaymentsReport } from "./payments-api";
import { ReceiptForm } from "./ReceiptForm";
import { Popup } from "./ui/popup";
import { PaymentSheet } from "./PaymentSheet";
import { PaymentQr, RecipientSettings, type Recipient } from "./PaymentQr";
import { formatDate, formatMonth } from "./format-date";

import { reminderText, remindersPath, type ReminderSummary } from "./zalo-reminder";
export function Payments({
  classId,
  className,
  month,
  refreshToken,
  canWrite,
  onDenied,
  onChanged,
  studentId,
  cards = true,
}: {
  classId: string;
  className: string;
  month: string;
  refreshToken: string;
  canWrite: boolean;
  /** Show only this student (the detail pane of the tuition screen); all students when omitted. */
  studentId?: string | null;
  /** False on the class list: only the account that receives money and the class total; no student cards. */
  cards?: boolean;
  onDenied: (error: ApiError) => void;
  onChanged: () => void;
}) {
  const [report, setReport] = useState<PaymentsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [receiptFor, setReceiptFor] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [recipientOpen, setRecipientOpen] = useState(false);
  const [receiptLocked, setReceiptLocked] = useState(false);
  const request = useRef(0);
  // Debt reminders sent to parents this month ("Đã nhắc 08/12"); a failure only hides the line.
  const [reminders, setReminders] = useState<Record<string, ReminderSummary>>({});
  const loadReminders = useCallback(async () => {
    try {
      const list = await api<{ students: ReminderSummary[] }>(remindersPath(classId, month));
      setReminders(Object.fromEntries(list.students.map((r) => [r.studentId, r])));
    } catch {
      setReminders({});
    }
  }, [classId, month]);
  useEffect(() => {
    void loadReminders();
  }, [loadReminders]);
  const load = useCallback(async () => {
    const current = ++request.current;
    setLoading(true);
    setError("");
    try {
      const result = await api<PaymentsReport>(
        `/billing/classes/${classId}/payments?month=${encodeURIComponent(month)}`,
      );
      if (request.current === current) setReport(result);
    } catch (e) {
      if (request.current !== current) return;
      setError(
        e instanceof ApiError
          ? Object.values(e.errors ?? {})
              .flat()
              .join(" ") || e.message
          : "Không thể tải công nợ. Vui lòng thử lại.",
      );
      if (e instanceof ApiError) onDenied(e);
    } finally {
      if (request.current === current) setLoading(false);
    }
  }, [classId, month, onDenied]);
  useRefreshOnReturn(() => load());
  useEffect(() => {
    void load();
    return () => {
      request.current++;
    };
  }, [load, refreshToken]);
  useEffect(() => {
    let active = true;
    api<Recipient>("/billing/recipient")
      .then((r) => active && setRecipient(r))
      .catch(() => active && setRecipient(null));
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (report?.status !== "pending" || loading || error) return;
    const timer = window.setTimeout(() => void load(), 1500);
    return () => window.clearTimeout(timer);
  }, [report, loading, error, load]);
  const receiptTarget = report?.students.find(
    (student) => student.studentId === receiptFor,
  );
  return (
    <section aria-label="Thanh toán và công nợ" className="payments-workspace">
      <div className="card-heading">
        <h3>Thanh toán và công nợ</h3>
      </div>
      {!studentId && (
      <div className="recipient-summary">
        <p>
          {recipient
            ? `Tài khoản nhận tiền: ${recipient.bankName} · ${recipient.accountNo} · ${recipient.accountName}`
            : "Chưa có tài khoản nhận tiền."}
        </p>
        <button type="button" onClick={() => setRecipientOpen(true)}>
          Thiết lập tài khoản nhận tiền
        </button>
      </div>
      )}
      {recipientOpen && (
        <Popup
          open
          title="Tài khoản nhận tiền"
          onOpenChange={(next) => {
            if (!next) setRecipientOpen(false);
          }}
        >
          <RecipientSettings
            canWrite={canWrite}
            onDenied={onDenied}
            onChanged={setRecipient}
          />
        </Popup>
      )}
      <p hidden={!!studentId}>
        Trả kỳ nợ cũ nhất trước. Tiền dư được giữ riêng, chưa tự dùng cho kỳ sau
        hoặc hoàn tiền. Quét QR hay ảnh chuyển khoản chưa xác nhận đã nhận tiền.
      </p>
      {loading && !report && <p role="status">Đang tải công nợ…</p>}
      {error && (
        <p role="alert" className="error">
          {error}{" "}
          <button type="button" onClick={() => void load()}>
            Thử lại
          </button>
        </p>
      )}
      {report && (
        <>
          {/* Only what needs the teacher's attention; fresh, settled figures need no banner. */}
          <p
            role="status"
            className="notice"
            hidden={!error && report.month === month && report.status === "ready"}
          >
            {error || report.month !== month
              ? "Chưa xác minh công nợ mới; dữ liệu dưới thuộc lần tải trước."
              : report.status === "pending"
                ? "Công nợ đang chờ cập nhật phí. Chưa thể nhận tiền."
                : report.status === "missing-rate"
                  ? "Công nợ chưa đầy đủ vì thiếu đơn giá. Chưa thể nhận tiền."
                  : report.status === "needs-review"
                    ? "Có tiền phân bổ vượt phí sau thay đổi học phí. Khoản này đang giữ để đối chiếu, không tự dùng lại. Chưa thể nhận tiền mới; cần xử lý qua nghiệp vụ điều chỉnh."
                    : ""}
          </p>
          {!studentId && <p>Tổng công nợ các kỳ: {money(report.totalDebtVnd)}</p>}
          <div className="tuition-students" hidden={!cards}>
            {cards && report.students
              .filter(
                (student) => !studentId || student.studentId === studentId,
              )
              .map((student) => (
                <article
                  key={student.studentId}
                  className="class-card pay-card"
                  aria-label={`Công nợ ${student.name}`}
                >
                  <div className="pay-summary">
                    <h4>Công nợ: {student.name}</h4>
                    <p className="pay-due">Tổng cần thu: {money(student.totalDebtVnd)}</p>
                    {student.unallocatedVnd !== "0" && (
                      <p>Tiền chưa phân bổ: {money(student.unallocatedVnd)}</p>
                    )}
                    {student.allocationExcessVnd !== "0" && (
                      <p className="notice">
                        Tiền giữ để đối chiếu:{" "}
                        {money(student.allocationExcessVnd)}
                      </p>
                    )}
                    <details className="pay-periods">
                      <summary>Chi tiết theo kỳ</summary>
                      <div className="pay-figures">
                        <p>
                          Nợ trước tháng {formatMonth(report.month)}:{" "}
                          {money(student.oldDebtVnd)}
                        </p>
                        <p>
                          Nợ tháng {formatMonth(report.month)}:{" "}
                          {money(student.currentDebtVnd)}
                        </p>
                      </div>
                    <ul aria-label="Công nợ từng kỳ">
                      {student.periods.map((period) => (
                        <li key={period.month}>
                          {formatMonth(period.month)} ·{" "}
                          {paymentStatus[period.status]} · Phí:{" "}
                          {money(period.feesVnd)} · Đã phân bổ:{" "}
                          {money(period.paidVnd)} · Còn nợ:{" "}
                          {money(period.debtVnd)}
                          {period.allocationExcessVnd !== "0" &&
                            ` · Giữ để đối chiếu: ${money(period.allocationExcessVnd)}`}
                        </li>
                      ))}
                    </ul>
                    </details>
                  </div>
                  <div className="pay-actions">
                    {reminders[student.studentId] && (
                      <p className="muted reminder-line">
                        {reminderText(reminders[student.studentId])}
                      </p>
                    )}
                    <PaymentQr
                      classId={classId}
                      className={className}
                      reminder={reminders[student.studentId]}
                      onReminded={() => void loadReminders()}
                      studentId={student.studentId}
                      studentName={student.name}
                      month={month}
                      version={report.version}
                      recipient={recipient}
                      enabled={
                        canWrite &&
                        !loading &&
                        !error &&
                        report.status === "ready" &&
                        report.month === month &&
                        student.totalDebtVnd !== "0"
                      }
                      onDenied={onDenied}
                    />
                    <button
                      type="button"
                      className="receipt-toggle primary"
                      onClick={() => setReceiptFor(student.studentId)}
                    >
                      Nhập khoản nhận tiền
                    </button>
                  </div>
                  <div className="pay-history">
                    <p>
                      {(() => {
                        const active = student.receipts.filter(
                          (x) => x.status === "active",
                        ).length;
                        const voided = student.receipts.length - active;
                        return active === 0 && voided === 0
                          ? "Chưa ghi nhận tiền."
                          : `Đã thu ${active} lần${voided ? ` · ${voided} đã huỷ hoặc sửa` : ""}`;
                      })()}
                    </p>
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() => setHistoryFor(student.studentId)}
                    >
                      Xem các lần thu
                    </button>
                  </div>
                </article>
              ))}
          </div>
          {receiptTarget && (
            <Popup
              open
              onOpenChange={(next) => {
                if (!next) setReceiptFor(null);
              }}
              title={`Nhận tiền học phí: ${receiptTarget.name}`}
              locked={receiptLocked}
              footer={
                <button
                  type="button"
                  onClick={() => void load()}
                  disabled={loading}
                >
                  Tải lại công nợ
                </button>
              }
            >
              <ReceiptForm
                key={receiptTarget.studentId}
                classId={classId}
                studentId={receiptTarget.studentId}
                studentName={receiptTarget.name}
                month={month}
                suggested={receiptTarget.totalDebtVnd}
                onUndone={() => {
                  void load();
                  onChanged();
                }}
                version={report.version}
                canWrite={
                  canWrite &&
                  !loading &&
                  !error &&
                  report.status === "ready" &&
                  report.month === month
                }
                onDenied={onDenied}
                canReplay={canWrite}
                onLockChange={setReceiptLocked}
                onSaved={() => {
                  setReceiptFor(null);
                  void load();
                  onChanged();
                }}
              />
            </Popup>
          )}
          {historyFor &&
            (() => {
              const target = report.students.find(
                (x) => x.studentId === historyFor,
              );
              return target ? (
                <PaymentSheet
                  classId={classId}
                  studentId={target.studentId}
                  studentName={target.name}
                  month={month}
                  canWrite={canWrite}
                  onClose={() => setHistoryFor(null)}
                  onDenied={onDenied}
                  onChanged={() => {
                    void load();
                    onChanged();
                  }}
                />
              ) : null;
            })()}
        </>
      )}
    </section>
  );
}
