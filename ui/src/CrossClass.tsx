import { ArrowRight } from "lucide-react";
import type { TeacherClass } from "./api";
import { classHref } from "./router";

type Target = "sessions" | "tuition" | "reports";

const copy = {
  today: {
    title: "Hôm nay",
    eyebrow: "BUỔI DẠY",
    hint: "Chọn lớp để xem buổi học và điểm danh.",
    action: "Điểm danh",
    section: "sessions" as Target,
  },
  billing: {
    title: "Học phí",
    eyebrow: "MỌI LỚP",
    hint: "Chọn lớp để xem học phí còn nợ và ghi nhận thu tiền.",
    action: "Học phí & thu tiền",
    section: "tuition" as Target,
  },
  reports: {
    title: "Báo cáo",
    eyebrow: "BÁO CÁO THÁNG",
    hint: "Chọn lớp để xem và xuất báo cáo tháng.",
    action: "Báo cáo tháng",
    section: "reports" as Target,
  },
};

// Interim cross-class entry points: each tab lists the classes and deep-links into the existing
// class screen. The dedicated aggregate screens replace the body of this component later (#44, #45, #47).
export function CrossClass({
  kind,
  classes,
  bare,
}: {
  kind: keyof typeof copy;
  classes: TeacherClass[];
  bare?: boolean;
}) {
  const c = copy[kind];
  return (
    <>
      {!bare && (
        <div className="page-heading compact">
          <div>
            <span className="eyebrow">{c.eyebrow}</span>
            <h1>{c.title}</h1>
            <p>{c.hint}</p>
          </div>
        </div>
      )}
      {classes.length ? (
        <ul className="cross-class" aria-label="Danh sách lớp">
          {classes.map((item) => (
            <li key={item.id}>
              <a
                className="cross-class-link"
                href={classHref(item.id, c.section)}
              >
                <strong>{item.name}</strong>
                <span>{item.subject}</span>
                <span className="cross-class-action">{c.action} <ArrowRight size={16} aria-hidden="true" /></span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <section className="empty">
          <h2>Chưa có lớp nào</h2>
          <p>Tạo lớp trong mục Lớp để bắt đầu.</p>
          <a className="button-link primary" href="#/classes">
            Tạo lớp đầu tiên
          </a>
        </section>
      )}
    </>
  );
}
