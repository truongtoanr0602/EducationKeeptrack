import { useEffect, useState } from "react";
import { api } from "./api";
import { loadPayments, type StudentPayments } from "./payments-api";
import { money } from "./tuition-api";
import { reportPath, type MonthlyExport, type ReportDraft } from "./reporting-api";
import { useReportFacts } from "./ReportChips";
import { classHref, learningHref } from "./router";
import { formatMonth } from "./format-date";
import { today } from "./roster-api";
import { Loading } from "./ui/loading";

type Tab = "fees" | "report" | "attendance" | "learning";
const tabs: [Tab, string][] = [
  ["fees", "Học phí"],
  ["report", "Báo cáo tháng"],
  ["attendance", "Điểm danh"],
  ["learning", "Học tập"],
];

// One student in one class this month, in four short tabs (round 3, Q19); each ends with the screen to act on.
export function StudentHub({ studentId, classId }: { studentId: string; classId: string }) {
  const [tab, setTab] = useState<Tab>("fees");
  const month = today().slice(0, 7);
  const path = reportPath(classId, studentId, month);
  const { facts, skills } = useReportFacts(path);
  const [fees, setFees] = useState<StudentPayments | null | undefined>(undefined);
  const [report, setReport] = useState<{ written: boolean; exported: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    setFees(undefined);
    setReport(null);
    loadPayments(classId, month).then(
      (r) => live && setFees(r.students.find((s) => s.studentId === studentId) ?? null),
      () => live && setFees(null),
    );
    Promise.all([api<ReportDraft>(path + "/draft"), api<MonthlyExport[]>(path + "/exports")]).then(
      ([d, x]) => live && setReport({ written: !!(d.comment.trim() || d.roadmap.trim()), exported: x.some((e) => e.state === "ready") }),
      () => live && setReport(null),
    );
    return () => {
      live = false;
    };
  }, [classId, studentId, month, path]);
  const period = fees?.periods.find((p) => p.month === month);
  const mastered = skills.filter((s) => s.state === "mastered");
  const review = skills.filter((s) => s.state === "not_mastered");
  return (
    <section className="student-hub panel" aria-label="Tình hình của em trong lớp">
      {/* Tabs look like the class tabs (round 4): text, the open one filled; not like buttons. */}
      <div className="hub-tabs" role="tablist" aria-label="Mục của học sinh">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`hub-${id}`}
            aria-selected={tab === id}
            aria-controls="hub-panel"
            className="hub-tab"
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div id="hub-panel" role="tabpanel" aria-labelledby={`hub-${tab}`} className="hub-panel">
        {tab === "fees" &&
          (fees === undefined ? (
            <Loading />
          ) : (
            <>
              <dl className="hub-figures">
                <div><dt>Còn nợ</dt><dd className="is-owed">{fees ? money(fees.totalDebtVnd) : "—"}</dd></div>
                <div><dt>Tiền học tháng {formatMonth(month)}</dt><dd>{period ? money(period.feesVnd) : "—"}</dd></div>
                <div><dt>Đã thu tháng này</dt><dd className="is-in">{period ? money(period.paidVnd) : "—"}</dd></div>
              </dl>
              <a className="button-link primary" href={`${location.pathname}?tuitionStudent=${studentId}${classHref(classId, "tuition")}`}>
                Học phí
              </a>
            </>
          ))}
        {tab === "report" && (
          <>
            <p>
              Báo cáo tháng {formatMonth(month)}:{" "}
              <strong>{!report ? "…" : report.exported ? "Đã xuất PDF" : report.written ? "Đã soạn" : "Chưa soạn"}</strong>
            </p>
            <a
              className="button-link primary"
              href={`${location.pathname}?reportClass=${classId}&reportStudent=${studentId}&reportMonth=${month}${classHref(classId, "reports")}`}
            >
              Báo cáo tháng
            </a>
          </>
        )}
        {tab === "attendance" && (
          <>
            <p>
              {!facts
                ? "…"
                : facts.held
                  ? `Tháng ${formatMonth(month)}: có mặt ${facts.present}/${facts.held} buổi${facts.absent ? `, vắng ${facts.absent} (${facts.excused} có phép)` : ""}.`
                  : `Tháng ${formatMonth(month)} chưa có buổi nào diễn ra.`}
            </p>
            <a className="button-link primary" href={classHref(classId, "sessions")}>
              Điểm danh
            </a>
          </>
        )}
        {tab === "learning" && (
          <>
            {skills.length ? (
              <>
                <p>Đã nắm {mastered.length}/{skills.length} kỹ năng.</p>
                {review.length > 0 && <p>Cần ôn: {review.map((s) => s.name).join(", ")}.</p>}
              </>
            ) : (
              <p>Lớp chưa có hồ sơ năng lực.</p>
            )}
            <div className="roster-actions">
              <a className="button-link primary" href={learningHref(classId, "competency")}>Hồ sơ năng lực</a>
              <a className="button-link" href={learningHref(classId, "assessments")}>Đánh giá</a>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
