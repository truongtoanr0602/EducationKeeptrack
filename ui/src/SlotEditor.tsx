import type { ReportDraft } from "./reporting-api";
import type { Slot } from "./ReportPage";
import { appendLine, ChipRow, commentChips, roadmapChips, useReportFacts } from "./ReportChips";
import { commentFit, FitNote, roadmapFit } from "./report-fit";

export const slotTitles: Record<Slot, string> = {
  header: "Tên, phụ huynh và biểu tượng",
  comment: "Nhận xét của giáo viên",
  roadmap: "Lộ trình tháng tới",
};

/**
 * What the teacher types into one slot of page 1 (round 4, Q23). The same fields on a phone (in a bottom sheet) and on a
 * computer (in place over the slot), with the same labels the earlier form had.
 */
export function SlotEditor({
  slot,
  draft,
  path,
  disabled,
  onChange,
}: {
  slot: Slot;
  draft: ReportDraft;
  path: string;
  disabled: boolean;
  onChange: (value: ReportDraft) => void;
}) {
  const { facts, skills } = useReportFacts(path);
  if (slot === "header")
    return (
      <fieldset className="slot-fields" disabled={disabled}>
        <label>
          Tên hiển thị trên báo cáo
          <input maxLength={160} value={draft.displayName ?? ""} placeholder="Dùng tên trong hồ sơ" onChange={(e) => onChange({ ...draft, displayName: e.target.value })} />
        </label>
        <label>
          Tên phụ huynh hiển thị
          <input maxLength={160} value={draft.parentDisplayName ?? ""} placeholder="Dùng tên trong hồ sơ" onChange={(e) => onChange({ ...draft, parentDisplayName: e.target.value })} />
        </label>
        <label>
          Liên hệ hiển thị
          <textarea maxLength={500} rows={2} value={draft.contactDisplay ?? ""} placeholder="Dùng số điện thoại và email trong hồ sơ" onChange={(e) => onChange({ ...draft, contactDisplay: e.target.value })} />
        </label>
        <label>
          Biểu tượng báo cáo
          <select value={draft.emoji} onChange={(e) => onChange({ ...draft, emoji: e.target.value })}>
            <option value="none">Không dùng</option>
            <option value="🙂">🙂 Khích lệ</option>
            <option value="⭐">⭐ Ngôi sao</option>
            <option value="📘">📘 Sách</option>
          </select>
        </label>
        <p className="muted">Tên và liên hệ đổi trên trang sau khi lưu.</p>
      </fieldset>
    );
  const comment = slot === "comment";
  const value = comment ? draft.comment : draft.roadmap;
  const set = (text: string) => onChange(comment ? { ...draft, comment: text } : { ...draft, roadmap: text });
  const fit = comment ? commentFit(value) : roadmapFit(value);
  return (
    <fieldset className="slot-fields" disabled={disabled}>
      <ChipRow
        label={comment ? "Thêm số liệu vào nhận xét" : "Thêm kỹ năng cần ôn vào lộ trình"}
        chips={comment ? commentChips(facts, skills) : roadmapChips(skills)}
        disabled={disabled}
        onAdd={(t) => set(appendLine(value, t))}
      />
      <label>
        {comment ? "Nhận xét báo cáo" : "Lộ trình báo cáo"}
        <textarea
          rows={8}
          maxLength={10000}
          autoFocus
          aria-describedby={`slot-${slot}-fit`}
          value={value}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <FitNote id={`slot-${slot}-fit`} {...fit} />
    </fieldset>
  );
}
