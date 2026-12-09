import { useEffect, useState } from "react";
import { api, ApiError } from "./api";
import type { Student } from "./roster-api";
import {
  reminderMessage,
  reminderText,
  zaloPhone,
  type ReminderSummary,
  type ReminderTransfer,
} from "./zalo-reminder";
import { notify } from "./ui/notify";

// A debt reminder the teacher sends a parent from their own Zalo (design decision 2026-12-09). Nothing is sent from
// the server: Zalo's business API needs a registered company, approved templates and a fee per message. The app writes
// the text, hands it and the QR to the phone's share sheet (or opens the parent's Zalo chat with the text copied), and
// keeps only the fact that a reminder went out, so the next time the teacher sees "Đã nhắc 08/12".

async function qrFile(dataUrl: string) {
  const blob = await (await fetch(dataUrl)).blob();
  return new File([blob], "ma-qr-hoc-phi.png", { type: blob.type || "image/png" });
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function ZaloReminder({
  classId,
  className,
  studentId,
  studentName,
  month,
  transfer,
  summary,
  onReminded,
  onDenied,
}: {
  classId: string;
  className: string;
  studentId: string;
  studentName: string;
  month: string;
  transfer: ReminderTransfer;
  summary?: ReminderSummary;
  onReminded: () => void;
  onDenied: (e: ApiError) => void;
}) {
  const [parent, setParent] = useState<{ name: string | null; phone: string | null } | null>(null);
  const [text, setText] = useState("");
  const [edited, setEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);

  useEffect(() => {
    let active = true;
    api<Student>(`/students/${studentId}`)
      .then((s) => active && setParent({ name: s.parentName, phone: s.phone }))
      .catch(() => active && setParent({ name: null, phone: null }));
    return () => {
      active = false;
    };
  }, [studentId]);
  useEffect(() => {
    if (!parent || edited) return;
    setText(reminderMessage({ parentName: parent.name, studentName, className, month, transfer }));
  }, [parent, edited, studentName, className, month, transfer]);
  useEffect(() => {
    let active = true;
    if (!transfer.qrDataUrl || typeof navigator.canShare !== "function") return;
    void qrFile(transfer.qrDataUrl).then((file) => {
      if (active) setCanShareFiles(navigator.canShare({ files: [file], text: "" }));
    });
    return () => {
      active = false;
    };
  }, [transfer.qrDataUrl]);

  const phone = zaloPhone(parent?.phone);
  const canShare = canShareFiles || typeof navigator.share === "function";

  async function record() {
    setBusy(true);
    try {
      await api(`/billing/classes/${classId}/reminders`, "POST", {
        studentId,
        month,
        amountVnd: transfer.amountVnd,
      });
      notify.success(`Đã ghi nhắc học phí cho phụ huynh ${studentName}`);
      onReminded();
    } catch (e) {
      notify.error("Chưa ghi được lần nhắc.", {
        description: e instanceof Error ? e.message : undefined,
      });
      if (e instanceof ApiError) onDenied(e);
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    try {
      const files = canShareFiles && transfer.qrDataUrl ? [await qrFile(transfer.qrDataUrl)] : undefined;
      await navigator.share(files ? { text, files } : { text });
      // The share sheet closed on a target: that is a reminder sent.
      await record();
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      notify.error("Không mở được bảng chia sẻ.", { description: "Dùng Chép lời nhắc rồi dán vào Zalo." });
    }
  }

  // Called from the link's click: the browser follows the link itself, so nothing waits on the clipboard first
  // and no popup blocker steps in.
  function copyForZalo() {
    void copy(text).then((copied) => {
      if (copied) notify.success("Đã chép lời nhắc", { description: "Dán vào khung chat Zalo vừa mở." });
    });
  }

  return (
    <section className="zalo-reminder" aria-labelledby="zalo-reminder-title">
      <h3 id="zalo-reminder-title">Nhắc phụ huynh qua Zalo</h3>
      {summary && <p className="muted">{reminderText(summary)}.</p>}
      <p className="hint">
        Ứng dụng không tự gửi tin. Bạn gửi từ Zalo của mình; mã QR không xác nhận tiền đã về.
      </p>
      <div className="field">
        <label htmlFor="zalo-reminder-text">Lời nhắc gửi phụ huynh</label>
        <textarea
          id="zalo-reminder-text"
          rows={6}
          value={text}
          disabled={!parent}
          onChange={(e) => {
            setEdited(true);
            setText(e.target.value);
          }}
        />
      </div>
      {parent && !phone && (
        <p className="notice">
          Hồ sơ của {studentName} chưa có số điện thoại hợp lệ, nên không mở thẳng được chat Zalo. Dùng Chép lời nhắc.
        </p>
      )}
      <div className="zalo-actions">
        {canShare && (
          <button type="button" className="primary" disabled={!parent || busy} onClick={() => void share()}>
            Gửi qua Zalo…
          </button>
        )}
        {phone && (
          <a
            className={canShare ? "button-link" : "button-link primary"}
            href={`https://zalo.me/${phone}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={copyForZalo}
          >
            Mở chat Zalo {phone}
          </a>
        )}
        <button
          type="button"
          disabled={!parent}
          onClick={async () => {
            if (await copy(text)) notify.success("Đã chép lời nhắc");
            else notify.error("Trình duyệt không cho chép. Chọn chữ trong ô rồi chép tay.");
          }}
        >
          Chép lời nhắc
        </button>
        {transfer.qrDataUrl && (
          <a className="button-link" href={transfer.qrDataUrl} download="ma-qr-hoc-phi.png">
            Tải ảnh QR
          </a>
        )}
      </div>
      <button type="button" disabled={busy} onClick={() => void record()}>
        {busy ? "Đang ghi…" : "Đã gửi xong: ghi là đã nhắc hôm nay"}
      </button>
    </section>
  );
}
