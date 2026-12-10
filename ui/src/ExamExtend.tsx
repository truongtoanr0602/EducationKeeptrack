import { useEffect, useState } from "react";
import { api } from "./api";
import type { Exam } from "./bank-api";
import { errorText } from "./personalization-api";
import { notify } from "./ui/notify";
import { Popup } from "./ui/popup";

// Gia hạn (#87): more minutes for one student who is working, or for every student working now. 1–30 minutes at a
// time, 60 in all for one attempt; the server decides and says who was skipped.

export type ExtendTarget = { id: string; name: string } | "class";

export function ExtendPopup({ path, exam, target, onClose, onDone, denied }: {
  path: string; exam: Exam; target: ExtendTarget | null; onClose: () => void; onDone: (exam: Exam) => void; denied: (e: unknown) => void;
}) {
  const [minutes, setMinutes] = useState("10");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (target) { setMinutes("10"); setError(""); }
  }, [target]);
  const value = Number(minutes);
  const valid = Number.isInteger(value) && value >= 1 && value <= 30;
  const who = target === "class" ? "cả lớp" : target?.name ?? "";
  async function extend() {
    if (!target || !valid) return;
    setBusy(true);
    setError("");
    try {
      const url = target === "class" ? `${path}/extend` : `${path}/seats/${target.id}/extend`;
      const result = await api<{ exam: Exam; extended: number; skipped: number }>(url, "POST", { minutes: value, version: exam.version });
      onDone(result.exam);
      notify.success(
        target === "class" ? `Đã thêm ${value} phút cho ${result.extended} em.` : `Đã thêm ${value} phút cho ${target.name}.`,
        target === "class" && result.skipped > 0 ? { description: `Bỏ qua ${result.skipped} em chưa vào, đã nộp, đã hết giờ hoặc đã thêm đủ 60 phút.` } : undefined,
      );
      onClose();
    } catch (e) {
      setError(errorText(e, "Chưa thêm giờ được."));
      denied(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Popup
      open={target !== null}
      onOpenChange={(open) => !open && onClose()}
      locked={busy}
      title={`Thêm giờ cho ${who}`}
      description={target === "class" ? "Chỉ áp cho các em đang làm và chưa hết giờ. Em chưa vào bài vẫn nhận đủ thời lượng khi vào." : "Hạn nộp của em lùi thêm số phút này. Mỗi bài được thêm tối đa 60 phút."}
      footer={
        <>
          <button className="primary" disabled={busy || !valid} onClick={() => void extend()}>
            {busy ? "Đang thêm…" : `Thêm ${valid ? value : ""} phút`}
          </button>
          <button disabled={busy} onClick={onClose}>Hủy</button>
        </>
      }
    >
      <div className="extend-choices" role="group" aria-label="Chọn nhanh">
        {[5, 10, 15].map((n) => (
          <button key={n} type="button" aria-pressed={value === n} className={value === n ? "selected" : undefined} onClick={() => setMinutes(String(n))}>
            {n} phút
          </button>
        ))}
      </div>
      <label>
        Số phút (1–30)
        <input type="number" inputMode="numeric" min={1} max={30} value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-invalid={!valid} />
      </label>
      {!valid && <p className="error">Nhập từ 1 đến 30 phút.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </Popup>
  );
}
