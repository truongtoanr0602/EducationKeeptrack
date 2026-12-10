import { useState } from "react";
import { api, ApiError } from "./api";
import { Popup } from "./ui/popup";
import { formatDate } from "./format-date";
import { href } from "./router";
import type { ClassSession } from "./session-api";

/** The session to cancel: one that exists, or a weekly-schedule slot with no session yet (it is created, then cancelled). */
export type CancelTarget = {
  classId: string;
  className: string;
  date: string;
  startTime: string;
  endTime: string;
  session?: ClassSession;
  /** Students already marked, to warn that their attendance and fee for this session go away. */
  marked?: number;
};

const REASONS = ["Giáo viên bận việc", "Nghỉ lễ", "Thời tiết", "Lớp xin nghỉ"];
const hhmm = (t: string) => t.slice(0, 5);
const weekday = (date: string) =>
  ["Chủ nhật", "thứ Hai", "thứ Ba", "thứ Tư", "thứ Năm", "thứ Sáu", "thứ Bảy"][new Date(`${date}T00:00:00`).getDay()];

/** The message a teacher pastes into the class's Zalo group; the system never sends it itself. */
export function cancelMessage(t: Pick<CancelTarget, "className" | "date" | "startTime">, reason: string) {
  return `Lớp ${t.className} nghỉ buổi ${hhmm(t.startTime)} ${weekday(t.date)} ${formatDate(t.date).slice(0, 5)}${reason ? ` vì ${reason.charAt(0).toLowerCase()}${reason.slice(1)}` : ""}. Giáo viên sẽ báo lịch học bù sau.`;
}

/** Link to the class's Lịch with the session selected, where "Tạo học bù cho buổi này" is. */
export function makeupHref(classId: string, date: string, sessionId: string) {
  const from = `${date.slice(0, 7)}-01`;
  const last = new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0).getDate();
  const query = new URLSearchParams({ sessionsFrom: from, sessionsTo: `${date.slice(0, 7)}-${String(last).padStart(2, "0")}`, session: sessionId });
  return `${location.pathname}?${query}${href({ name: "class", classId, section: "sessions" })}`;
}

/**
 * "Cho nghỉ buổi này" (round 4, Q8–Q12): a reason (quick picks or typed; the server requires one), a warning when the
 * session already has attendance, then the next steps: copy a message for parents and open Zalo, or arrange a make-up.
 */
export function CancelSession({
  target,
  onClose,
  onCancelled,
}: {
  target: CancelTarget;
  onClose: () => void;
  onCancelled: (session: ClassSession) => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<ClassSession | null>(null);
  const [copied, setCopied] = useState(false);
  const base = `/classes/${target.classId}/sessions`;

  async function cancel() {
    if (!reason.trim()) {
      setError("Vui lòng chọn hoặc nhập lý do nghỉ.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const session =
        target.session ??
        (await api<ClassSession>(base, "POST", {
          date: target.date,
          startTime: target.startTime,
          endTime: target.endTime,
          kind: "regular",
          replacesSessionId: null,
        }));
      const cancelled = await api<ClassSession>(`${base}/${session.id}`, "PUT", {
        status: "cancelled",
        reason: reason.trim(),
        version: session.version,
      });
      setDone(cancelled);
      onCancelled(cancelled);
    } catch (e) {
      setError(
        e instanceof ApiError
          ? Object.values(e.errors ?? {}).flat().join(" ") || e.message
          : "Không thể cho nghỉ buổi học. Vui lòng thử lại.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function copyAndOpen() {
    try {
      await navigator.clipboard.writeText(cancelMessage(target, reason.trim()));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const when = `${hhmm(target.startTime)}–${hhmm(target.endTime)} ${weekday(target.date)} ${formatDate(target.date)}`;
  return (
    <Popup
      open
      onOpenChange={(open) => !open && onClose()}
      title={done ? "Đã cho nghỉ buổi học" : "Cho nghỉ buổi học"}
      description={`${target.className} · ${when}`}
      locked={busy}
      footer={
        done ? (
          <button type="button" onClick={onClose}>
            Xong
          </button>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={onClose}>
              Không nghỉ
            </button>
            <button type="button" className="primary danger" disabled={busy} onClick={() => void cancel()}>
              {busy ? "Đang lưu…" : "Cho nghỉ buổi này"}
            </button>
          </>
        )
      }
    >
      {!done && (
        <div className="cancel-session">
          {!!target.marked && (
            <p className="notice" role="alert">
              Buổi này đã điểm danh {target.marked} em. Cho nghỉ sẽ bỏ điểm danh và học phí của buổi này.
            </p>
          )}
          <fieldset>
            <legend>Lý do nghỉ</legend>
            <div className="filter-chips">
              {REASONS.map((r) => (
                <button key={r} type="button" className="filter-chip" aria-pressed={reason === r} onClick={() => setReason(r)}>
                  {r}
                </button>
              ))}
            </div>
            <label className="field">
              Hoặc ghi lý do khác
              <input value={REASONS.includes(reason) ? "" : reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
            </label>
          </fieldset>
          <p className="muted">Buổi nghỉ không tính học phí cho cả lớp. Có thể khôi phục nếu bấm nhầm, khi chưa qua ngày học.</p>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </div>
      )}
      {done && (
        <div className="cancel-session">
          <p>Báo phụ huynh và xếp buổi học bù khi đã có lịch:</p>
          <blockquote className="cancel-message">{cancelMessage(target, reason.trim())}</blockquote>
          <div className="roster-actions">
            <a
              className="button-link primary"
              href="https://chat.zalo.me/"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void copyAndOpen()}
            >
              Chép tin nhắn và mở Zalo
            </a>
            <a className="button-link" href={makeupHref(target.classId, target.date, done.id)}>
              Xếp buổi học bù
            </a>
          </div>
          {copied && <p role="status">Đã chép tin nhắn. Dán vào nhóm Zalo của lớp.</p>}
        </div>
      )}
    </Popup>
  );
}
