import { BarChart3, ChevronLeft, ChevronRight, MoreHorizontal, TriangleAlert } from "lucide-react";
import { Menu } from "./ui/menu";
import { CancelSession } from "./CancelSession";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { SetupCard } from "./SetupCard";
import { api, ApiError, type Me } from "./api";
import { useAccess } from "./access";
import {
  type Attendance,
  type AttendanceStatus,
  type ClassSession,
  saveAttendance,
  sessionStatusNames,
} from "./session-api";
import { today as todayDate } from "./roster-api";
import { useSwr } from "./swr";
import {
  loadToday,
  shiftDate,
  type TodaySession,
  type TodayView,
} from "./today-api";
import { formatDay } from "./format-date";
import { Loading } from "./ui/loading";
import { notify } from "./ui/notify";
import { href } from "./router";
import type { Attention } from "./TodayCalendar";

const TodayCalendar = lazy(() => import("./TodayCalendar"));

type Mark = { status: "present" | "absent"; excused: boolean };
type Undo = { studentId: string; before: Attendance; version: number }[];

const hhmm = (t: string) => t.slice(0, 5);
const message = (e: unknown) =>
  e instanceof ApiError
    ? Object.values(e.errors ?? {})
        .flat()
        .join(" ") || e.message
    : "Không thể lưu. Vui lòng thử lại.";

// Everyone starts as present; only exceptions need a tap (ADR 0005).
const defaults = (data: Attendance[]): Record<string, Mark> =>
  Object.fromEntries(
    data.map((r) => [
      r.studentId,
      {
        status: r.status === "absent" ? "absent" : "present",
        excused: r.excused,
      },
    ]),
  );

// Puts the marks back as they were before a save. Used by the card's own button and by the toast, which may outlive the
// card (another day picked): it only needs the saved versions.
const revertMarks = (classId: string, sessionId: string, steps: Undo) =>
  saveAttendance(
    classId,
    sessionId,
    steps.map((step) => ({
      studentId: step.studentId,
      status: step.before.status,
      reason: step.before.status === "absent" ? step.before.reason : null,
      excused: step.before.status === "absent" && step.before.excused,
      version: step.version,
    })),
  );

function SessionCard({
  item,
  canWrite,
  onChanged,
  onDenied,
}: {
  item: TodaySession;
  canWrite: boolean;
  onChanged: () => void;
  onDenied: (e: unknown) => void;
}) {
  const { session } = item;
  const base = `/classes/${item.classId}/sessions/${session.id}`;
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Attendance[]>([]);
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [undo, setUndo] = useState<Undo | null>(null);
  const [notice, setNotice] = useState("");
  // The toast of the last save: undoing from the card closes it, so the same change is never undone twice.
  const toastId = useRef<string | number | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [version, setVersion] = useState(session.version);
  const [status, setStatus] = useState(session.status);
  const [cancelling, setCancelling] = useState(false);
  // A mistaken cancel can be put back while the day has not passed (the server also refuses once a make-up exists).
  const restorable = status === "cancelled" && session.date >= todayDate();
  async function restore() {
    setBusy(true);
    setError("");
    try {
      const back = await api<ClassSession>(base, "PUT", { status: "planned", version });
      setVersion(back.version);
      setStatus("planned");
      notify.success(`Đã khôi phục buổi ${item.className}`);
      onChanged();
    } catch (e) {
      setError(message(e));
      onDenied(e);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    setVersion(session.version);
    setStatus(session.status);
  }, [session.version, session.status]);

  const load = useCallback(async () => {
    setError("");
    try {
      const data = await api<Attendance[]>(`${base}/attendance`);
      setRows(data);
      setMarks(defaults(data));
    } catch (e) {
      setError(message(e));
      onDenied(e);
    }
  }, [base, onDenied]);
  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const toggle = (id: string) =>
    setMarks((m) => ({
      ...m,
      [id]: {
        status: m[id].status === "present" ? "absent" : "present",
        excused: false,
      },
    }));
  const writable = canWrite && status !== "cancelled";
  const unmarked = rows.some((r) => r.status === "unmarked");
  const dirty = rows.some((r) => {
    const m = marks[r.studentId];
    return m && (m.status !== r.status || m.excused !== r.excused);
  });

  const mark = (
    row: Attendance,
    to: AttendanceStatus,
    excused: boolean,
    v: number,
  ) => ({
    studentId: row.studentId,
    status: to,
    reason: to === "absent" ? row.reason : null,
    excused: to === "absent" && excused,
    version: v,
  });
  async function save() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (status === "planned") {
        const held = await api<ClassSession>(base, "PUT", {
          status: "held",
          version,
        });
        setVersion(held.version);
        setStatus("held");
      }
      const changed = rows
        .map((row) => ({ row, m: marks[row.studentId] }))
        .filter(
          ({ row, m }) =>
            m && (m.status !== row.status || m.excused !== row.excused),
        );
      // Optimistic: the card shows the new marks at once; a failure below reloads the saved ones.
      setRows((all) =>
        all.map((row) => {
          const m = marks[row.studentId];
          return m ? { ...row, status: m.status, excused: m.excused } : row;
        }),
      );
      // One request for the whole card: the server saves every change or none.
      const next = changed.length
        ? await saveAttendance(
            item.classId,
            session.id,
            changed.map(({ row, m }) =>
              mark(row, m.status, m.excused, row.version),
            ),
          )
        : rows;
      const done: Undo = changed.map(({ row }) => ({
        studentId: row.studentId,
        before: row,
        version: next.find((r) => r.studentId === row.studentId)!.version,
      }));
      setRows(next);
      setUndo(done.length ? done : null);
      setNotice(
        done.length
          ? `Đã lưu điểm danh (${done.length} thay đổi).`
          : "Không có thay đổi.",
      );
      if (done.length)
        toastId.current = notify.success(
          `Đã lưu điểm danh ${item.className}`,
          {
            description: `${done.length} thay đổi`,
            undone: `Đã hoàn tác điểm danh ${item.className}.`,
            undo: async () => {
              toastId.current = null;
              await revertMarks(item.classId, session.id, done);
              if (mounted.current) {
                setUndo(null);
                setNotice("Đã hoàn tác.");
                await load();
              }
              onChanged();
            },
          },
        );
      onChanged();
    } catch (e) {
      setError(message(e));
      onDenied(e);
      await load();
    } finally {
      setBusy(false);
    }
  }
  async function revert() {
    if (!undo) return;
    setBusy(true);
    setError("");
    if (toastId.current !== null) toast.dismiss(toastId.current);
    toastId.current = null;
    try {
      await revertMarks(item.classId, session.id, undo);
      setUndo(null);
      setNotice("Đã hoàn tác.");
      await load();
      onChanged();
    } catch (e) {
      setError(message(e));
      onDenied(e);
      await load();
    } finally {
      setBusy(false);
    }
  }

  const marked = item.present + item.absent;
  return (
    <li className={`today-card status-${status}`}>
      {canWrite && (status !== "cancelled" || restorable) && (
        <Menu
          label={`Thêm cho buổi ${item.className}`}
          className="today-more"
          trigger={<MoreHorizontal size={20} aria-hidden="true" />}
        >
          {status !== "cancelled" ? (
            <button type="button" aria-haspopup="dialog" onClick={() => setCancelling(true)}>
              Cho nghỉ buổi này
            </button>
          ) : (
            <button type="button" disabled={busy} onClick={() => void restore()}>
              Khôi phục buổi học
            </button>
          )}
        </Menu>
      )}
      {cancelling && (
        <CancelSession
          target={{
            classId: item.classId,
            className: item.className,
            date: session.date,
            startTime: session.startTime,
            endTime: session.endTime,
            session: { ...session, version, status },
            marked,
          }}
          onClose={() => setCancelling(false)}
          onCancelled={(s) => {
            setVersion(s.version);
            setStatus("cancelled");
            setOpen(false);
            onChanged();
          }}
        />
      )}
      <button
        className="today-head"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="today-title">
          <strong>{item.className}</strong>
          <span>
            <span className="today-time">
              {hhmm(session.startTime)}–{hhmm(session.endTime)}
            </span>
            {" · "}
            {item.subject}
            {session.kind === "makeup" ? " · Học bù" : ""}
          </span>
          {status === "cancelled" && session.reason && (
            <span className="today-reason">Nghỉ: {session.reason}</span>
          )}
        </span>
        <span className="today-meta">
          <span className="chip">{sessionStatusNames[status]}</span>
          <span>
            {marked}/{item.students} đã điểm danh
          </span>
        </span>
        {/* The one thing a teacher opens this screen for, as big as the card. */}
        {!open && status !== "cancelled" && (
          <span className="today-cta" aria-hidden="true">
            {marked > 0 ? "Xem / sửa điểm danh" : "Điểm danh"}
          </span>
        )}
      </button>
      {open && (
        <div className="today-body">
          {status === "cancelled" && (
            <p className="notice">
              Buổi đã nghỉ{session.reason ? ` (${session.reason})` : ""}: chỉ xem điểm danh cũ.
            </p>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          {/* Everyone starts as present (round 3, Q4) while the header still says 0/N: say so, and how to change it. */}
          {writable && unmarked && rows.length > 0 && (
            <p className="today-hint">Mọi em đang để sẵn Có mặt. Chạm vào tên em vắng, rồi bấm Lưu điểm danh.</p>
          )}
          <ul
            className="today-students"
            aria-label={`Điểm danh ${item.className}`}
          >
            {rows.map((r) => {
              const m = marks[r.studentId] ?? {
                status: "present",
                excused: false,
              };
              return (
                <li key={r.studentId} className={`today-student ${m.status}`}>
                  <button
                    aria-pressed={m.status === "absent"}
                    aria-label={`${r.name}: ${m.status === "present" ? "Có mặt" : "Vắng"}. Chạm để đổi`}
                    disabled={busy || !writable}
                    onClick={() => toggle(r.studentId)}
                  >
                    <span>{r.name}</span>
                    <strong>
                      {m.status === "present" ? "Có mặt" : "Vắng"}
                    </strong>
                  </button>
                  {m.status === "absent" && (
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={m.excused}
                        disabled={busy || !writable}
                        onChange={(e) =>
                          setMarks((all) => ({
                            ...all,
                            [r.studentId]: { ...m, excused: e.target.checked },
                          }))
                        }
                      />
                      Nghỉ có phép
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
          {rows.length === 0 && !error && (
            <p>Không có học sinh đăng ký trong ngày này.</p>
          )}
          {writable && rows.length > 0 && (
            <div className="today-actions">
              <button
                className="primary"
                disabled={busy || (!dirty && !unmarked && status === "held")}
                onClick={() => void save()}
              >
                {busy ? "Đang lưu…" : "Lưu điểm danh"}
              </button>
              {undo && (
                <button disabled={busy} onClick={() => void revert()}>
                  Hoàn tác
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function Today({ me }: { me: Me }) {
  const { canWrite, denied } = useAccess(me);
  const [date, setDate] = useState<string | undefined>();
  const picker = useRef<HTMLInputElement>(null);
  const {
    data: view,
    error: failure,
    reload: refresh,
  } = useSwr<TodayView>(`today:${date ?? ""}`, () => loadToday(date));
  const error = failure
    ? failure instanceof Error
      ? failure.message
      : "Không thể tải buổi dạy."
    : "";
  useEffect(() => {
    if (failure) denied(failure);
  }, [failure, denied]);
  const current = view?.date;
  const [refreshKey, setRefreshKey] = useState(0);
  const [attention, setAttention] = useState<Attention | null>(null);
  const now = todayDate();
  return (
    <>
      <div className="page-heading compact">
        <h1>Hôm nay</h1>
      </div>
      <div className="day-stepper" role="group" aria-label="Chọn ngày">
        <button
          type="button"
          className="icon-button"
          aria-label="Hôm trước"
          disabled={!current}
          onClick={() => current && setDate(shiftDate(current, -1))}
        >
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="day-stepper-value"
          aria-label={`${current ? formatDay(current, now.slice(0, 4)) : ""}. Chọn ngày khác`}
          disabled={!current}
          onClick={() => {
            const input = picker.current;
            if (!input) return;
            try {
              input.showPicker();
            } catch {
              input.focus();
            }
          }}
        >
          {current ? formatDay(current, now.slice(0, 4)) : "…"}
        </button>
        <input
          ref={picker}
          type="date"
          className="day-stepper-input"
          tabIndex={-1}
          aria-hidden="true"
          value={current ?? ""}
          onChange={(e) => {
            const picked = e.target.value;
            if (picked) setDate(picked === now ? undefined : picked);
          }}
        />
        <button
          type="button"
          className="icon-button"
          aria-label="Hôm sau"
          disabled={!current}
          onClick={() => current && setDate(shiftDate(current, 1))}
        >
          <ChevronRight size={20} aria-hidden="true" />
        </button>
        {date !== undefined && date !== now && (
          <button type="button" onClick={() => setDate(undefined)}>
            Về hôm nay
          </button>
        )}
      </div>
      <div className="today-layout">
        <aside className="today-main" aria-label="Buổi học của ngày đang chọn">
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {!view && !error && <Loading />}
          {view && view.sessions.length === 0 && (
            <section className="empty">
              <h2>Không có buổi học nào</h2>
              <p>
                Các buổi theo lịch tuần của lớp hiện ở đây. Buổi riêng hoặc học
                bù thì tạo trong mục Lịch của lớp.
              </p>
              <a className="button-link primary" href={href({ name: "classes" })}>
                Mở danh sách lớp
              </a>
            </section>
          )}
          {view && view.sessions.length > 0 && (
            <ul className="today-list" aria-label="Buổi học trong ngày">
              {view.sessions.map((item) => (
                <SessionCard
                  key={item.session.id}
                  item={item}
                  canWrite={canWrite}
                  onChanged={() => {
                    void refresh();
                    setRefreshKey((k) => k + 1);
                  }}
                  onDenied={denied}
                />
              ))}
            </ul>
          )}
        </aside>
        <div className="today-side">
          <ToDo
            attention={attention}
            onJump={(d) => setDate(d === now ? undefined : d)}
          />
          <a className="today-stats-tile" href={href({ name: "stats" })}>
            <BarChart3 size={22} aria-hidden="true" />
            <span>
              <strong>Thống kê tháng này</strong>
              <small>Học phí, tiền đã nhận, giờ dạy, chuyên cần</small>
            </span>
          </a>
          {/* Below the day's classes and the to-do list: taking attendance comes first (round 4, Q17). */}
          <SetupCard me={me} />
          <Suspense fallback={null}>
            <TodayCalendar
              selected={current ?? date ?? now}
              today={now}
              refreshKey={refreshKey}
              canWrite={canWrite}
              onCreated={() => void refresh()}
              onSelect={(d) => setDate(d === now ? undefined : d)}
              onAttention={setAttention}
            />
          </Suspense>
        </div>
      </div>
    </>
  );
}

/**
 * "Việc cần làm" on Hôm nay (design-system MASTER §7), built only from what the screen already loads: the setup steps
 * and the shown week's or month's attendance gaps. Debts and monthly reports are links, not counts: counting debts
 * reads every class and would slow the landing screen down.
 */
function ToDo({
  attention,
  onJump,
}: {
  attention: Attention | null;
  onJump: (date: string) => void;
}) {
  const a = attention;
  const gaps = a && (a.missing > 0 || a.overdue > 0) && a.oldest;
  const count = 2 + (gaps ? 1 : 0) + (a && a.unplanned > 0 ? 1 : 0);
  // One line under the day's sessions; it opens by itself only when attendance is missing, the one item that is urgent.
  return (
    <section className="todo" aria-labelledby="todo-title">
      <details key={gaps ? "attn" : "calm"} open={!!gaps}>
      <summary>
        <h2 id="todo-title">Việc cần làm</h2>
        <span className={gaps ? "todo-count attn" : "todo-count"}>{count}</span>
      </summary>
      <ul className="todo-list">
        {gaps && (
          <li className="todo-item attn">
            <span role="status">
              <TriangleAlert size={16} aria-hidden="true" className="todo-alert" />
              {a.unit === "tuần" ? "Tuần này" : "Tháng này"}:{" "}
              {[
                a.missing > 0 && `${a.missing} buổi chưa điểm danh`,
                a.overdue > 0 && `${a.overdue} buổi quá hạn`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <button type="button" onClick={() => onJump(a.oldest!)}>
              Tới ngày cũ nhất
            </button>
          </li>
        )}
        {a && a.unplanned > 0 && (
          <li className="todo-item">
            <span>
              {a.unplanned} buổi theo lịch tuần chưa được tạo trong{" "}
              {a.unit === "tuần" ? "tuần" : "tháng"} này
            </span>
            <span className="muted">Chọn ngày có vòng nét đứt trên lịch để tạo.</span>
          </li>
        )}
        <li className="todo-item">
          <span>Thu học phí còn nợ</span>
          <a className="button-link" href={href({ name: "billing" })}>
            Mở Học phí
          </a>
        </li>
        <li className="todo-item">
          <span>Gửi báo cáo tháng cho phụ huynh</span>
          <a className="button-link" href={href({ name: "reports" })}>
            Mở Báo cáo
          </a>
        </li>
      </ul>
      </details>
    </section>
  );
}
