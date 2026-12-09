import { useEffect, useState } from "react";
import type { Me, TeacherClass } from "./api";
import { useAccess } from "./access";
import { CrossClass } from "./CrossClass";
import { today } from "./roster-api";
import { money } from "./tuition-api";
import { loadMonth } from "./reports-api";
import { useSwr } from "./swr";
import { classHref } from "./router";
import { Loading } from "./ui/loading";

const notReady: Record<string, string> = {
  pending: "đang cập nhật học phí",
  "missing-rate": "thiếu đơn giá",
  "needs-review": "có tiền cần đối chiếu",
};

// "Báo cáo": the month at a glance. Drafting and exporting the PDF per student stays one step away.
export function MonthReport({
  me,
  classes,
}: {
  me: Me;
  classes: TeacherClass[];
}) {
  const { denied } = useAccess(me);
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const { data, error: failure } = useSwr(`month:${month}`, () =>
    loadMonth(month),
  );
  const error = failure
    ? failure instanceof Error
      ? failure.message
      : "Không thể tải báo cáo."
    : "";
  useEffect(() => {
    if (failure) denied(failure);
  }, [failure, denied]);
  const [attendance, moneyMonth] = data ?? [];
  const rate =
    attendance?.attendanceRate == null
      ? "—"
      : `${Math.round(attendance.attendanceRate * 100)}%`;
  const warnings = (moneyMonth?.classes ?? []).filter(
    (c) => c.status !== "ready",
  );
  return (
    <>
      <div className="page-heading compact">
        <div>
          <span className="eyebrow">BÁO CÁO THÁNG</span>
          <h1>Báo cáo</h1>
        </div>
      </div>
      <label className="field">
        Tháng
        <input
          type="month"
          value={month}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!data && !error && <Loading />}
      {data && attendance && moneyMonth && (
        <>
          <ul className="report-cards" aria-label="Số liệu tháng">
            <li>
              <span>Buổi đã dạy</span>
              <strong>{attendance.held}</strong>
              <small>
                {attendance.planned} dự kiến · {attendance.cancelled} đã hủy
              </small>
            </li>
            <li>
              <span>Chuyên cần</span>
              <strong>{rate}</strong>
              <small>
                {attendance.present} có mặt · {attendance.absent} vắng
              </small>
            </li>
            <li>
              <span>Đã thu trong tháng</span>
              <strong>{money(moneyMonth.receivedVnd)}</strong>
              <small>Học phí phát sinh {money(moneyMonth.feesVnd)}</small>
            </li>
            <li>
              <span>Còn nợ</span>
              <strong>{money(moneyMonth.debtVnd)}</strong>
              <small>Tất cả các kỳ, tính đến hôm nay</small>
            </li>
          </ul>
          {warnings.length > 0 && (
            // One notice, not one paragraph per class: an account with many classes got a wall of warnings.
            <div className="notice report-warnings" role="note">
              <p>
                Số liệu học phí của {warnings.length} lớp có thể chưa đầy đủ.
              </p>
              <details>
                <summary>Xem các lớp và mở học phí từng lớp</summary>
                <ul>
                  {warnings.map((c) => (
                    <li key={c.classId}>
                      <a href={classHref(c.classId, "tuition")}>
                        {c.className}
                      </a>
                      <span className="muted">
                        {" "}
                        · {notReady[c.status] ?? c.status}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )}
        </>
      )}
      <h2 className="report-sub">Báo cáo PDF gửi phụ huynh</h2>
      <CrossClass kind="reports" classes={classes} bare />
    </>
  );
}
