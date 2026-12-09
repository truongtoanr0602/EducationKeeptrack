import { ArrowLeft, MessageCircle, Phone } from "lucide-react";
import { zaloUrl } from "./share-report";
import { useEffect, useState } from "react";
import { api, ApiError, type Me } from "./api";
import { statusNames, type EnrollmentStatus, type Student } from "./roster-api";
import { classHref, href } from "./router";
import { formatDate } from "./format-date";
import { Loading } from "./ui/loading";
import { StudentHub } from "./StudentHub";

type StudentClass = {
  classId: string;
  className: string;
  subject: string;
  status: EnrollmentStatus;
  startDate: string;
  endDate: string | null;
};

// One student across every class: contact details and, per class, the shortcuts the teacher needs
// (attendance, tuition, assessments). AI entries appear only when the account has AI permission.
export function StudentDetail({
  me,
  studentId,
}: {
  me: Me;
  studentId: string;
}) {
  const [student, setStudent] = useState<Student | null>(null);
  const [classes, setClasses] = useState<StudentClass[]>([]);
  // The class the hub below shows; a student in several classes picks one from the list.
  const [shownClass, setShownClass] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    setStudent(null);
    setError("");
    Promise.all([
      api<Student>(`/students/${studentId}`),
      api<StudentClass[]>(`/students/${studentId}/classes`),
    ])
      .then(([s, c]) => {
        if (!live) return;
        setStudent(s);
        setClasses(c);
      })
      .catch((e) => {
        if (live)
          setError(
            e instanceof ApiError && e.status === 404
              ? "Không tìm thấy học sinh."
              : "Không thể tải học sinh. Vui lòng thử lại.",
          );
      });
    return () => {
      live = false;
    };
  }, [studentId]);
  return (
    <>
      <p className="breadcrumb">
        <a href={href({ name: "classes" })}><ArrowLeft size={18} aria-hidden="true" /> Lớp học</a>
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {!student && !error && <Loading />}
      {student && (
        <>
          <div className="page-heading compact">
            <div>
              <h1>{student.name}</h1>
            </div>
          </div>
          {student.phone && (
            <div className="student-call">
              <a className="button-link primary" href={`tel:${student.phone}`}>
                <Phone size={18} aria-hidden="true" /> Gọi phụ huynh
              </a>
              <a className="button-link" href={zaloUrl(student.phone)} target="_blank" rel="noopener noreferrer">
                <MessageCircle size={18} aria-hidden="true" /> Zalo
              </a>
            </div>
          )}
          <section className="panel student-contact" aria-label="Liên hệ">
            {student.parentName && <p>Phụ huynh: {student.parentName}</p>}
            {student.phone && (
              <p>
                Điện thoại: <a href={`tel:${student.phone}`}>{student.phone}</a>
              </p>
            )}
            {student.email && <p>Email: {student.email}</p>}
            {student.notes && <p>Ghi chú: {student.notes}</p>}
            {!student.parentName &&
              !student.phone &&
              !student.email &&
              !student.notes && <p>Chưa có thông tin liên hệ.</p>}
            {classes[0] && (
              <a
                className="button-link"
                href={classHref(classes[0].classId, "students")}
              >
                Sửa hồ sơ trong danh sách lớp
              </a>
            )}
          </section>
          <h2 className="report-sub">Các lớp của học sinh</h2>
          {classes.length === 0 && <p>Học sinh chưa ghi danh lớp nào.</p>}
          <ul className="cross-class" aria-label="Lớp của học sinh">
            {classes.map((c) => (
              <li key={c.classId} className="billing-card">
                <button
                  type="button"
                  className="billing-row hub-class"
                  aria-pressed={(shownClass || classes[0]?.classId) === c.classId}
                  onClick={() => setShownClass(c.classId)}
                >
                  <span className="billing-who">
                    <strong>{c.className}</strong>
                    <span>
                      {c.subject} · {statusNames[c.status]} · từ{" "}
                      {formatDate(c.startDate)}
                      {c.endDate ? ` đến ${formatDate(c.endDate)}` : ""}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {classes.length > 0 && (
            <StudentHub
              key={shownClass || classes[0].classId}
              studentId={student.id}
              classId={shownClass || classes[0].classId}
            />
          )}
        </>
      )}
    </>
  );
}
