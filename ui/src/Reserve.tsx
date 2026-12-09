import { vnDateTime } from "./format-date";
import { MoneyField } from "./ui/money-field";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { api, ApiError } from "./api";
import { today } from "./roster-api";
import { money } from "./tuition-api";
import { CancelReserve, ReserveLedgerBlock } from "./ReserveLedger";
import {
  reserveStatus,
  type ReserveDraft,
  type ReserveReport,
  type ReserveRequest,
  type StudentReserve,
} from "./reserve-api";
import { formatDate } from "./format-date";
import { toast } from "sonner";
import { Popup } from "./ui/popup";

const text = (e: unknown) =>
  e instanceof ApiError
    ? Object.values(e.errors ?? {})
        .flat()
        .join(" ") || e.message
    : "Không thể hoàn tất thao tác. Vui lòng thử lại.";

export function Reserve({
  classId,
  month,
  refreshToken,
  canWrite,
  onDenied,
  onChanged,
  studentId,
}: {
  classId: string;
  month: string;
  refreshToken: string;
  canWrite: boolean;
  /** Show only this student; all students when omitted. */
  studentId?: string | null;
  onDenied: (error: ApiError) => void;
  onChanged: () => void;
}) {
  const [report, setReport] = useState<ReserveReport | null>(null);
  const [error, setError] = useState("");
  const request = useRef(0);
  const load = useCallback(async () => {
    const current = ++request.current;
    try {
      const result = await api<ReserveReport>(
        `/billing/classes/${classId}/reserve?month=${encodeURIComponent(month)}`,
      );
      if (request.current === current) {
        setReport(result);
        setError("");
      }
    } catch (e) {
      if (request.current !== current) return;
      setError(text(e));
      if (e instanceof ApiError) onDenied(e);
    }
  }, [classId, month, onDenied]);
  useEffect(() => {
    void load();
    return () => {
      request.current++;
    };
  }, [load, refreshToken]);
  const changed = () => {
    void load();
    onChanged();
  };
  return (
    <section aria-label="Tiền trả trước và bảo lưu" className="reserve-panel">
      <h3>Tiền trả trước và bảo lưu nghỉ ốm</h3>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {report && (
        <>
          {(() => {
            // The policy's first clause is the answer; the long explanation folds under it.
            const message = report.policy.message;
            const cut = message.indexOf(": ");
            if (cut < 0)
              return (
                <p className="notice" data-testid="reserve-policy">
                  {message}
                </p>
              );
            return (
              <details className="notice reserve-policy" data-testid="reserve-policy">
                <summary>{message.slice(0, cut)}.</summary>
                <p>{message.slice(cut + 2)}</p>
              </details>
            );
          })()}
          {report.students
            .filter((student) => !studentId || student.studentId === studentId)
            .map((student) => (
              <StudentReserveCard
                key={student.studentId}
                classId={classId}
                student={student}
                version={report.version}
                canWrite={canWrite}
                onDenied={onDenied}
                onChanged={changed}
              />
            ))}
        </>
      )}
    </section>
  );
}

function StudentReserveCard({
  classId,
  student,
  version,
  canWrite,
  onDenied,
  onChanged,
}: {
  classId: string;
  student: StudentReserve;
  version: number;
  canWrite: boolean;
  onDenied: (error: ApiError) => void;
  onChanged: () => void;
}) {
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestLocked, setRequestLocked] = useState(false);
  const hasMoney = BigInt(student.collectedVnd) > 0n;
  if (!hasMoney && student.requests.length === 0) return null;
  return (
    <article aria-label={`Tiền trả trước của ${student.name}`}>
      <h4>{student.name}</h4>
      <p data-testid={`reserve-summary-${student.studentId}`}>
        Đã thu {money(student.collectedVnd)} · Đã dùng cho học phí{" "}
        {money(student.usedVnd)} · Chưa dùng {money(student.unusedVnd)} · Đã nằm
        trong bảo lưu {money(student.reservedVnd)} · Có thể xét bảo lưu tối đa{" "}
        {money(student.availableVnd)}
      </p>
      <div className="table-wrap" tabIndex={0}>
        <table>
          <caption>Nguồn tiền đã thu</caption>
          <thead>
            <tr>
              <th>Ngày nhận</th>
              <th>Ghi chú</th>
              <th>Đã thu</th>
              <th>Đã dùng</th>
              <th>Chưa dùng</th>
              <th>Đã bảo lưu</th>
              <th>Còn xét được</th>
            </tr>
          </thead>
          <tbody>
            {student.sources.map((s) => (
              <tr key={s.receiptId}>
                <td>{formatDate(s.receivedOn)}</td>
                <td>{s.note ?? "—"}</td>
                <td>{money(s.collectedVnd)}</td>
                <td>{money(s.usedVnd)}</td>
                <td>{money(s.unusedVnd)}</td>
                <td>{money(s.reservedVnd)}</td>
                <td>{money(s.availableVnd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ReserveLedgerBlock
        classId={classId}
        student={student}
        version={version}
        canWrite={canWrite}
        onDenied={onDenied}
        onChanged={onChanged}
      />
      {student.requests.map((r) => (
        <div key={`${r.id}:${r.version}`}>
          <RequestCard
            classId={classId}
            request={r}
            canWrite={canWrite}
            onDenied={onDenied}
            onChanged={onChanged}
          />
          {r.status === "approved" && r.canCancel && canWrite && (
            <CancelReserve
              classId={classId}
              request={r}
              onDenied={onDenied}
              onDone={onChanged}
            />
          )}
          {r.status === "approved" && !r.canCancel && (
            <p className="notice">
              Đã khấu trừ {money(r.usedVnd)}, còn {money(r.remainingVnd)}. Hủy
              các lần khấu trừ trước khi hủy bảo lưu.
            </p>
          )}
        </div>
      ))}
      {canWrite && BigInt(student.availableVnd) > 0n && (
        <button type="button" onClick={() => setRequestOpen(true)}>
          Ghi đề nghị bảo lưu
        </button>
      )}
      {requestOpen && (
        <Popup
          open
          onOpenChange={(next) => {
            if (!next) setRequestOpen(false);
          }}
          title={`Đề nghị bảo lưu nghỉ ốm: ${student.name}`}
          locked={requestLocked}
        >
          <RequestForm
            classId={classId}
            studentId={student.studentId}
            max={student.availableVnd}
            onDenied={onDenied}
            onLockChange={setRequestLocked}
            onSaved={() => {
              toast.success("Đã ghi đề nghị bảo lưu.");
              setRequestOpen(false);
              onChanged();
            }}
          />
        </Popup>
      )}
      {!canWrite && (
        <p className="notice">
          Chỉ xem: cần quyền sử dụng còn hạn để ghi đề nghị hoặc quyết định bảo
          lưu.
        </p>
      )}
    </article>
  );
}

function RequestForm({
  classId,
  studentId,
  max,
  onDenied,
  onLockChange,
  onSaved,
}: {
  classId: string;
  studentId: string;
  max: string;
  onDenied: (error: ApiError) => void;
  // Keeps the popup open while a request may already have committed, so the retry reuses its idempotency key.
  onLockChange?: (locked: boolean) => void;
  onSaved: () => void;
}) {
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [reason, setReason] = useState("");
  const [evidence, setEvidence] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  // The exact command is kept after a transport failure: it may already have committed.
  const pending = useRef<ReserveDraft | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (!pending.current) {
      if (
        !reason.trim() ||
        !/^\d{1,18}$/.test(amount) ||
        BigInt(amount) <= 0n ||
        !from ||
        !to ||
        to < from
      ) {
        setError("Nhập khoảng ngày nghỉ, lý do và số tiền nguyên đồng dương.");
        return;
      }
      pending.current = {
        studentId,
        absentFrom: from,
        absentTo: to,
        reason,
        evidenceNote: evidence,
        amountVnd: amount,
        idempotencyKey: crypto.randomUUID(),
      };
    }
    setBusy(true);
    try {
      await api<ReserveRequest>(
        `/billing/classes/${classId}/reserve/requests`,
        "POST",
        pending.current,
      );
      pending.current = null;
      setUncertain(false);
      setReason("");
      setEvidence("");
      setAmount("");
      onSaved();
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) {
        pending.current = null;
        setUncertain(false);
        setError(text(e));
        onDenied(e);
      } else {
        setUncertain(true);
        setError(
          "Kết quả lưu chưa rõ. Thử lại đề nghị này để đối chiếu, tránh ghi trùng.",
        );
      }
    } finally {
      setBusy(false);
    }
  }
  const locked = busy || uncertain;
  useEffect(() => {
    onLockChange?.(locked);
    return () => onLockChange?.(false);
  }, [locked, onLockChange]);
  return (
    <form
      className="roster-form"
      aria-label="Ghi đề nghị bảo lưu"
      onSubmit={submit}
      noValidate
      aria-busy={busy}
    >
      <p>
        Tối đa {money(max)} (tiền đã thu, chưa dùng và chưa nằm trong bảo lưu
        hoặc đề nghị khác).
      </p>
      <label className="field">
        Nghỉ từ ngày
        <input
          type="date"
          value={from}
          disabled={locked}
          onChange={(e) => setFrom(e.target.value)}
        />
      </label>
      <label className="field">
        Nghỉ đến ngày
        <input
          type="date"
          value={to}
          disabled={locked}
          onChange={(e) => setTo(e.target.value)}
        />
      </label>
      <label className="field">
        Lý do nghỉ
        <textarea
          maxLength={1000}
          value={reason}
          disabled={locked}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <label className="field">
        Ghi chú minh chứng (không bắt buộc)
        <textarea
          maxLength={1000}
          value={evidence}
          disabled={locked}
          onChange={(e) => setEvidence(e.target.value)}
        />
      </label>
      <MoneyField
        label="Số tiền đề nghị bảo lưu (đồng)"
        value={amount}
        disabled={locked}
        maxDigits={18}
        onChange={setAmount}
      />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button className="primary" disabled={busy}>
        {busy ? "Đang lưu…" : uncertain ? "Thử lại đề nghị" : "Ghi đề nghị"}
      </button>
    </form>
  );
}

function RequestCard({
  classId,
  request,
  canWrite,
  onDenied,
  onChanged,
}: {
  classId: string;
  request: ReserveRequest;
  canWrite: boolean;
  onDenied: (error: ApiError) => void;
  onChanged: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const pending = useRef<{
    decision: string;
    reason: string;
    idempotencyKey: string;
    version: number;
  } | null>(null);
  async function decide(decision: "approve" | "reject") {
    if (busy) return;
    setError("");
    if (!pending.current) {
      if (!reason.trim()) {
        setError("Nhập lý do quyết định.");
        return;
      }
      pending.current = {
        decision,
        reason,
        idempotencyKey: crypto.randomUUID(),
        version: request.version,
      };
    }
    setBusy(true);
    try {
      await api<ReserveRequest>(
        `/billing/classes/${classId}/reserve/requests/${request.id}/decision`,
        "POST",
        pending.current,
      );
      pending.current = null;
      setUncertain(false);
      onChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) {
        pending.current = null;
        setUncertain(false);
        setError(text(e));
        onDenied(e);
        if (e.status === 409) onChanged();
      } else {
        setUncertain(true);
        setError(
          "Kết quả chưa rõ. Bấm lại cùng quyết định để đối chiếu, tránh quyết định trùng.",
        );
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="reserve-request" data-status={request.status}>
      <p>
        <strong>{reserveStatus[request.status]}</strong> ·{" "}
        {money(request.requestedVnd)} · nghỉ {request.absentFrom} đến{" "}
        {request.absentTo} · {request.reason}
        {request.evidenceNote ? ` · Minh chứng: ${request.evidenceNote}` : ""}
      </p>
      {request.sources.length > 0 && (
        <p>
          Lấy từ:{" "}
          {request.sources
            .map(
              (s) =>
                `khoản nhận ${formatDate(s.receivedOn)} (${money(s.amountVnd)})`,
            )
            .join("; ")}
        </p>
      )}
      <details>
        <summary>Lịch sử ({request.history.length})</summary>
        <ul>
          {request.history.map((h) => (
            <li key={h.version}>
              {vnDateTime(h.at)} ·{" "}
              {h.action === "requested"
                ? "Ghi đề nghị"
                : h.action === "approved"
                  ? "Duyệt"
                  : h.action === "cancelled"
                    ? "Hủy bảo lưu"
                    : "Từ chối"}
              : {h.reason}
            </li>
          ))}
        </ul>
      </details>
      {request.status === "pending" && canWrite && (
        <div>
          <label className="field">
            Lý do quyết định
            <input
              maxLength={1000}
              value={reason}
              disabled={busy || uncertain}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button
              className="primary"
              disabled={busy}
              onClick={() => void decide("approve")}
            >
              Duyệt bảo lưu
            </button>
            <button disabled={busy} onClick={() => void decide("reject")}>
              Từ chối
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
