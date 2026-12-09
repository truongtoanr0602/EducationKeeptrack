import { useEffect, useId, useState } from "react";
import { BookOpen, User } from "lucide-react";
import { api, type TeacherClass } from "./api";
import type { Student } from "./roster-api";
import { href } from "./router";
import { matches } from "./text-search";
import { Popup } from "./ui/popup";

const LIMIT = 8;

/**
 * Global quick search (design-system MASTER §7): students and classes by name, with or without diacritics. Classes
 * come from the shell; the student list is read the first time search opens, never at start-up.
 */
export function QuickSearch({
  open,
  onOpenChange,
  classes,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  classes: TeacherClass[];
}) {
  const [query, setQuery] = useState("");
  const [students, setStudents] = useState<Student[] | null>(null);
  const [error, setError] = useState("");
  const countId = useId();
  useEffect(() => {
    if (!open || students) return;
    let active = true;
    api<Student[]>("/students").then(
      (list) => active && setStudents(list),
      (e) =>
        active &&
        setError(e instanceof Error ? e.message : "Không tải được danh sách học sinh."),
    );
    return () => {
      active = false;
    };
  }, [open, students]);
  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const q = query.trim();
  const foundClasses = q ? classes.filter((c) => matches(q, c.name, c.subject)) : [];
  const foundStudents =
    q && students ? students.filter((s) => matches(q, s.name, s.parentName, s.phone)) : [];
  const total = foundClasses.length + foundStudents.length;
  const go = (to: string) => {
    onOpenChange(false);
    window.location.hash = to;
  };

  return (
    <Popup open={open} onOpenChange={onOpenChange} title="Tìm nhanh" guard={false}>
      <form
        className="quick-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          const first = foundStudents[0]
            ? href({ name: "student", studentId: foundStudents[0].id })
            : foundClasses[0]
              ? href({ name: "class", classId: foundClasses[0].id, section: "students" })
              : null;
          if (first) go(first);
        }}
      >
        <label className="field">
          Tên học sinh, phụ huynh, số điện thoại hoặc lớp
          <input
            type="search"
            autoFocus
            value={query}
            enterKeyHint="search"
            aria-describedby={countId}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <p id={countId} className="muted" aria-live="polite">
          {!q
            ? "Gõ không dấu cũng được, ví dụ “nguyen”."
            : !students && !error
              ? "Đang tải danh sách học sinh…"
              : total === 0
                ? "Không tìm thấy kết quả nào."
                : `${total} kết quả`}
        </p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {foundStudents.length > 0 && (
          <section aria-label="Học sinh">
            <h3>Học sinh</h3>
            <ul className="search-results">
              {foundStudents.slice(0, LIMIT).map((s) => (
                <li key={s.id}>
                  <a
                    href={href({ name: "student", studentId: s.id })}
                    onClick={() => onOpenChange(false)}
                  >
                    <User size={18} aria-hidden="true" />
                    <span>
                      <strong>{s.name}</strong>
                      {(s.parentName || s.phone) && (
                        <small>{[s.parentName, s.phone].filter(Boolean).join(" · ")}</small>
                      )}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
            {foundStudents.length > LIMIT && (
              <p className="muted">
                Còn {foundStudents.length - LIMIT} học sinh khác; gõ thêm để thu hẹp.
              </p>
            )}
          </section>
        )}
        {foundClasses.length > 0 && (
          <section aria-label="Lớp">
            <h3>Lớp</h3>
            <ul className="search-results">
              {foundClasses.slice(0, LIMIT).map((c) => (
                <li key={c.id}>
                  <a
                    href={href({ name: "class", classId: c.id, section: "students" })}
                    onClick={() => onOpenChange(false)}
                  >
                    <BookOpen size={18} aria-hidden="true" />
                    <span>
                      <strong>{c.name}</strong>
                      <small>{c.subject}</small>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
            {foundClasses.length > LIMIT && (
              <p className="muted">
                Còn {foundClasses.length - LIMIT} lớp khác; gõ thêm để thu hẹp.
              </p>
            )}
          </section>
        )}
      </form>
    </Popup>
  );
}

