import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { levelLabel } from "./bank-api";
import { errorText } from "./personalization-api";
import { Loading } from "./ui/loading";
import { Popup } from "./ui/popup";

// Phân tích câu (#89): for each question of the exam, how the submitted attempts went, and what was most often answered wrong.

const SeatWork = lazy(() => import("./ExamTake").then((m) => ({ default: m.SeatWork })));

type OptionTally = { key: string; text: string; count: number; correct: boolean };
type ItemRow = {
  order: number; code: string; type: string; level: string; stem: string; primarySkillId: string; skillCode: string | null;
  submitted: number; right: number; wrong: number; blank: number; pending: number;
  options: OptionTally[]; commonWrongOption: string | null; commonWrong: { values: string[]; count: number }[];
};
type Analysis = { submitted: number; items: ItemRow[]; skills: { id: string; code: string | null; name: string | null }[] };

const share = (n: number, of: number) => (of > 0 ? Math.round((n * 100) / of) : 0);

export function ItemAnalysisCard({ path, refreshKey }: { path: string; refreshKey: number }) {
  const [data, setData] = useState<Analysis | null>(null);
  const [error, setError] = useState("");
  const [skill, setSkill] = useState("");
  const [sort, setSort] = useState<"order" | "wrong">("wrong");
  useEffect(() => {
    api<Analysis>(`${path}/analysis`).then(setData, (e) => setError(errorText(e, "Không tải được phân tích câu.")));
  }, [path, refreshKey]);
  const rows = useMemo(() => {
    const list = (data?.items ?? []).filter((x) => !skill || x.primarySkillId === skill);
    return sort === "order" ? list : [...list].sort((a, b) => share(b.wrong + b.blank, b.submitted) - share(a.wrong + a.blank, a.submitted) || a.order - b.order);
  }, [data, skill, sort]);
  return (
    <section className="card no-print item-analysis" aria-label="Phân tích câu">
      <h2>Phân tích câu</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {!data ? !error && <Loading /> : data.submitted === 0 ? (
        <p className="muted">Chưa có bài nộp nào.</p>
      ) : (
        <>
          <p className="hint">Tính trên {data.submitted} bài đã nộp. Đúng là được đủ điểm của câu.</p>
          <div className="form-actions">
            <label>Kỹ năng
              <select value={skill} onChange={(e) => setSkill(e.target.value)}>
                <option value="">Tất cả</option>
                {data.skills.map((s) => <option key={s.id} value={s.id}>{s.code ?? "?"}{s.name ? ` — ${s.name}` : ""}</option>)}
              </select>
            </label>
            <label>Sắp xếp
              <select value={sort} onChange={(e) => setSort(e.target.value as "order" | "wrong")}>
                <option value="wrong">Sai nhiều nhất trước</option>
                <option value="order">Theo thứ tự câu</option>
              </select>
            </label>
          </div>
          <ol className="analysis-list">
            {rows.map((x) => {
              const missed = share(x.wrong + x.blank, x.submitted);
              return (
                <li key={x.order} className={missed >= 50 ? "analysis-weak" : undefined}>
                  <div className="question-meta">
                    <strong>Câu {x.order}</strong><span>{x.code}</span>
                    <span className={`level-chip level-${x.level}`}>{levelLabel(x.level)}</span><span>{x.skillCode}</span>
                  </div>
                  <p className="analysis-stem">{x.stem}</p>
                  <div className="analysis-bar" role="img" aria-label={`Đúng ${x.right}, sai ${x.wrong}, bỏ trống ${x.blank}${x.pending ? `, chờ chấm ${x.pending}` : ""} trên ${x.submitted} bài`}>
                    <span className="right" style={{ flexGrow: x.right }} />
                    <span className="wrong" style={{ flexGrow: x.wrong }} />
                    <span className="blank" style={{ flexGrow: x.blank }} />
                    <span className="pending" style={{ flexGrow: x.pending }} />
                  </div>
                  <p className="analysis-counts">
                    Đúng <strong>{x.right}</strong> ({share(x.right, x.submitted)}%) · Sai <strong>{x.wrong}</strong> · Bỏ trống <strong>{x.blank}</strong>
                    {x.pending > 0 && <> · Chờ chấm <strong>{x.pending}</strong></>}
                  </p>
                  {x.options.length > 0 && (
                    <p className="analysis-detail">
                      Đã chọn: {x.options.map((o) => `${o.key}${o.correct ? " (đúng)" : ""}: ${o.count}`).join(" · ")}
                      {x.commonWrongOption && <> — hay chọn sai nhất: <strong>{x.commonWrongOption}</strong></>}
                    </p>
                  )}
                  {x.commonWrong.length > 0 && (
                    <p className="analysis-detail">
                      Sai thường gặp: {x.commonWrong.map((w, i) => <span key={i}>{i > 0 && " · "}<q>{w.values.join(" | ")}</q> ×{w.count}</span>)}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}

/** Opens one student's submitted work over the exam screen. */
export function SeatWorkPopup({ path, student, onClose }: { path: string; student: { id: string; name: string } | null; onClose: () => void }) {
  return (
    <Popup open={student !== null} onOpenChange={(open) => !open && onClose()} title={student ? `Bài làm của ${student.name}` : ""} variant="side">
      {student && (
        <Suspense fallback={<Loading />}>
          <SeatWork path={`${path}/seats/${student.id}/answers`} />
        </Suspense>
      )}
    </Popup>
  );
}
