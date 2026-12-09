import { Sparkles } from "lucide-react";
import { useState } from "react";
import { api, ApiError } from "./api";
import type { ReportDraft } from "./reporting-api";
import { appendLine, ChipRow, commentChips, roadmapChips, useReportFacts } from "./ReportChips";

export function ReportDraftForm({
  draft,
  path,
  disabled,
  dirty,
  onChange,
  onSave,
}: {
  draft: ReportDraft;
  path?: string;
  disabled: boolean;
  dirty: boolean;
  onChange: (value: ReportDraft) => void;
  onSave: () => void;
}) {
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMessage, setAiMessage] = useState("");
  const [aiError, setAiError] = useState("");
  const { facts, skills } = useReportFacts(path ?? "");

  async function generateAiComment() {
    if (!path) return;
    setAiBusy(true);
    setAiError("");
    setAiMessage("AI đang tổng hợp điểm danh và kết quả học tập trong tháng...");
    try {
      const res = await api<{ comment: string; roadmap: string }>(
        `${path}/ai-comment`,
        "POST",
        {},
      );
      onChange({
        ...draft,
        comment: res.comment,
        roadmap: res.roadmap,
      });
      setAiMessage("AI đã soạn xong nhận xét và lộ trình. Bạn có thể chỉnh sửa trước khi lưu.");
    } catch (e) {
      setAiError(
        e instanceof ApiError
          ? Object.values(e.errors ?? {}).flat().join(" ") || e.message
          : e instanceof Error
            ? e.message
            : "Không thể tạo nhận xét bằng AI lúc này.",
      );
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <form
      className="report-draft"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <fieldset disabled={disabled || aiBusy}>
        <legend>Nội dung báo cáo</legend>

        {path && (
          <div
            style={{
              marginBottom: "16px",
              padding: "10px",
              background: "#f0f6ff",
              border: "1px solid #1a73e8",
              borderRadius: "6px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span style={{ fontWeight: 600, color: "var(--color-primary)" }}>
                <Sparkles size={18} aria-hidden="true" /> Soạn nhận xét bằng AI
              </span>
              <button
                type="button"
                className="primary"
                disabled={disabled || aiBusy}
                onClick={() => void generateAiComment()}
              >
                {aiBusy ? "Đang xử lý..." : "AI soạn nhận xét & lộ trình"}
              </button>
            </div>
            {aiMessage && (
              <p
                style={{
                  margin: "6px 0 0 0",
                  fontSize: "13px",
                  color: "green",
                }}
              >
                {aiMessage}
              </p>
            )}
            {aiError && (
              <p style={{ margin: "6px 0 0 0", fontSize: "13px", color: "red" }}>
                {aiError}
              </p>
            )}
          </div>
        )}

        {path && (
          <ChipRow
            label="Thêm số liệu vào nhận xét"
            chips={commentChips(facts, skills)}
            disabled={disabled || aiBusy}
            onAdd={(t) => onChange({ ...draft, comment: appendLine(draft.comment, t) })}
          />
        )}
        <label>
          Nhận xét báo cáo
          <textarea
            rows={5}
            maxLength={10000}
            aria-describedby="report-comment-fit"
            value={draft.comment}
            onChange={(e) => onChange({ ...draft, comment: e.target.value })}
          />
        </label>
        <FitNote id="report-comment-fit" {...commentFit(draft.comment)} />
        {path && (
          <ChipRow
            label="Thêm kỹ năng cần ôn vào lộ trình"
            chips={roadmapChips(skills)}
            disabled={disabled || aiBusy}
            onAdd={(t) => onChange({ ...draft, roadmap: appendLine(draft.roadmap, t) })}
          />
        )}
        <label>
          Lộ trình báo cáo
          <textarea
            rows={5}
            maxLength={10000}
            aria-describedby="report-roadmap-fit"
            value={draft.roadmap}
            onChange={(e) => onChange({ ...draft, roadmap: e.target.value })}
          />
        </label>
        <FitNote id="report-roadmap-fit" {...roadmapFit(draft.roadmap)} />
        {/* How the student and parent are named on the PDF: rarely changed, so folded away. */}
        <details className="report-extra">
          <summary>Tên, liên hệ và biểu tượng trên báo cáo</summary>
        <label>
          Tên hiển thị trên báo cáo
          <input
            maxLength={160}
            value={draft.displayName ?? ""}
            onChange={(e) =>
              onChange({ ...draft, displayName: e.target.value })
            }
            placeholder="Dùng tên trong hồ sơ"
          />
        </label>
        <label>
          Tên phụ huynh hiển thị
          <input
            maxLength={160}
            value={draft.parentDisplayName ?? ""}
            onChange={(e) =>
              onChange({ ...draft, parentDisplayName: e.target.value })
            }
          />
        </label>
        <label>
          Liên hệ hiển thị
          <textarea
            maxLength={500}
            value={draft.contactDisplay ?? ""}
            onChange={(e) =>
              onChange({ ...draft, contactDisplay: e.target.value })
            }
          />
        </label>
        <label>
          Biểu tượng báo cáo
          <select
            value={draft.emoji}
            onChange={(e) => onChange({ ...draft, emoji: e.target.value })}
          >
            <option value="none">Không dùng</option>
            <option value="🙂">🙂 Khích lệ</option>
            <option value="⭐">⭐ Ngôi sao</option>
            <option value="📘">📘 Sách</option>
          </select>
        </label>
        </details>
        <button disabled={!dirty} type="submit">
          Lưu bản nháp báo cáo
        </button>
      </fieldset>
    </form>
  );
}

// Page 1 of the PDF is what the teacher screenshots for the parent. These are the lengths that still fit beside the
// tiles, results and payment box; going over is allowed (the rest flows to page 2), the note only says so.
const COMMENT_FITS = 500;
const ROADMAP_FITS = 5;
export function commentFit(text: string) {
  const used = text.trim().length;
  return { text: `${used}/${COMMENT_FITS} ký tự`, over: used > COMMENT_FITS };
}
export function roadmapFit(text: string) {
  const lines = text.split("\n").filter((l) => l.trim()).length;
  return { text: `${lines}/${ROADMAP_FITS} dòng`, over: lines > ROADMAP_FITS || text.trim().length > COMMENT_FITS };
}
function FitNote({ id, text, over }: { id: string; text: string; over: boolean }) {
  return (
    <p id={id} className={over ? "fit-note over" : "fit-note"}>
      {text} · {over ? "dài hơn trang 1, phần dư sẽ sang trang 2 và không có trong ảnh gửi phụ huynh" : "vừa trang 1"}
    </p>
  );
}
