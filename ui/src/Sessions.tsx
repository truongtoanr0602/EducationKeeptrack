import { useRefreshOnReturn } from "./ui/use-refresh-on-return";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ApiError, type Me, type TeacherClass } from "./api";
import { today } from "./roster-api";
import { AttendanceBoard } from "./AttendanceBoard";
import { ScheduleForm } from "./ScheduleForm";
import { Popup } from "./ui/popup";
import { toast } from "sonner";
import { SessionForm } from "./SessionForm";
import { SessionStatusForm } from "./SessionStatusForm";
import { Login } from "./Login";
import {
  weekDays,
  sessionLabel,
  sessionStatusNames,
  type WeeklySchedule,
  type ClassSession,
  type MissingAttendance,
  type DateRange,
} from "./session-api";
import { formatDate, formatMonth } from "./format-date";
import { CalendarPlus } from "lucide-react";
import { Menu } from "./ui/menu";
import { loadRange } from "./calendar-api";
import { MonthStepper } from "./ui/month-stepper";

/** The whole calendar month holding `date` (yyyy-MM-dd or yyyy-MM). */
function monthRange(date = today()): DateRange {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  return {
    from: `${date.slice(0, 7)}-01`,
    to: `${date.slice(0, 7)}-${new Date(Date.UTC(year, month, 0)).getUTCDate()}`,
  };
}
// A phone shows the chosen session in a sheet over the list; a wide screen keeps list and session side by side.
const narrow = () => window.matchMedia?.("(max-width: 1023px)").matches ?? false;
const shortDays = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

export function Sessions({
  classroom,
  me,
  onChanged,
}: {
  classroom: TeacherClass;
  me: Me;
  onChanged?: () => void;
}) {
  // The viewed range survives reload/navigation through the query string, like other screen state.
  const initialRange = useMemo(() => {
    const query = new URLSearchParams(window.location.search);
    const from = query.get("sessionsFrom") ?? "";
    const to = query.get("sessionsTo") ?? "";
    return /^\d{4}-\d{2}-\d{2}$/.test(from) &&
      /^\d{4}-\d{2}-\d{2}$/.test(to) &&
      from <= to
      ? { from, to }
      : monthRange();
  }, []);
  const [range, setRange] = useState(initialRange);
  const [appliedRange, setAppliedRange] = useState(initialRange);
  const [phone, setPhone] = useState(narrow);
  useEffect(() => {
    const query = window.matchMedia?.("(max-width: 1023px)");
    if (!query) return;
    const update = () => setPhone(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const month = appliedRange.from.slice(0, 7);
  const showMonth = (value: string) => {
    const next = monthRange(value);
    setRange(next);
    setSelectedId(null);
    void load(next);
  };
  const [schedule, setSchedule] = useState<WeeklySchedule>({
    version: 0,
    effectiveFrom: null,
    slots: [],
  });
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  // Attendance counts and class size per session, for the second line of each row (round 4, Q18).
  const [counts, setCounts] = useState<Map<string, { present: number; students: number }>>(new Map());
  const [missing, setMissing] = useState<MissingAttendance[]>([]);
  // "Xếp buổi học bù" after cancelling on Hôm nay opens this screen with the cancelled session selected.
  const [selectedId, setSelectedId] = useState<string | null>(() => new URLSearchParams(window.location.search).get("session"));
  const [form, setForm] = useState<
    { kind: "schedule" } | { kind: "session"; source?: ClassSession } | null
  >(null);
  const [formLocked, setFormLocked] = useState(false);
  const [access, setAccess] = useState(me.access);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = `/classes/${classroom.id}`;
  const denied = useCallback((e: ApiError) => {
    if (e.status === 401) setSessionExpired(true);
    if (e.status === 403)
      void api<Me>("/auth/me")
        .then((user) => setAccess(user.access))
        .catch(() =>
          setAccess((current) => ({
            ...current,
            canRead: false,
            canWrite: false,
          })),
        );
  }, []);
  const load = useCallback(
    async (dates: DateRange) => {
      setLoading(true);
      setError("");
      try {
        const query = `from=${encodeURIComponent(dates.from)}&to=${encodeURIComponent(dates.to)}`;
        const [weekly, items, incomplete, range] = await Promise.all([
          api<WeeklySchedule>(`${path}/schedule`),
          api<ClassSession[]>(`${path}/sessions?${query}`),
          api<MissingAttendance[]>(`${path}/attendance-missing?${query}`),
          // Only extra detail on the rows: the list still works without it.
          loadRange(dates.from, dates.to).catch(() => null),
        ]);
        setCounts(
          new Map(
            (range?.sessions ?? []).map((x) => [
              x.session.id,
              { present: x.present, students: x.students },
            ]),
          ),
        );
        setSchedule(weekly);
        setSessions(items);
        setMissing(incomplete);
        setAppliedRange(dates);
        const url = new URL(window.location.href);
        url.searchParams.set("sessionsFrom", dates.from);
        url.searchParams.set("sessionsTo", dates.to);
        window.history.replaceState(null, "", url);
      } catch (e) {
        setError(
          e instanceof ApiError
            ? Object.values(e.errors ?? {})
                .flat()
                .join(" ") || e.message
            : "Không thể tải lịch và buổi học.",
        );
        if (e instanceof ApiError) denied(e);
      } finally {
        setLoading(false);
      }
    },
    [path, denied],
  );
  useRefreshOnReturn(() => load(range));
  useEffect(() => {
    void load(initialRange);
  }, [load, initialRange]);
  async function generate() {
    setBusy(true);
    setError("");
    try {
      await api(`${path}/sessions/generate`, "POST", {
        ...range,
        scheduleVersion: schedule.version,
      });
      await load(range);
      onChanged?.();
    } catch (e) {
      setError(
        e instanceof ApiError
          ? Object.values(e.errors ?? {})
              .flat()
              .join(" ") || e.message
          : "Không thể tạo buổi học. Vui lòng thử lại.",
      );
      if (e instanceof ApiError) denied(e);
    } finally {
      setBusy(false);
    }
  }
  function saved() {
    toast.success(
      form?.kind === "schedule"
        ? "Lịch tuần đã được lưu."
        : "Buổi học đã được tạo.",
    );
    setForm(null);
    void load(appliedRange);
    onChanged?.();
  }
  async function resume() {
    const user = await api<Me>("/auth/me");
    if (user.email !== me.email) {
      window.location.assign("/");
      return;
    }
    setAccess(user.access);
    setSessionExpired(false);
    await load(appliedRange);
  }
  // On a wide screen the right half would otherwise say "Chọn một buổi…": open today's session, else the next one,
  // else the month's last. A phone opens a session as a popup, so nothing is chosen for it.
  useEffect(() => {
    if (phone || selectedId || sessions.length === 0) return;
    const now = today();
    const sorted = [...sessions].sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
    const pick = sorted.find((s) => s.date >= now) ?? sorted[sorted.length - 1];
    setSelectedId(pick.id);
  }, [phone, selectedId, sessions]);
  const selected = sessions.find((s) => s.id === selectedId);
  return (
    <section
      className="sessions-workspace roster"
      aria-label="Lịch và điểm danh"
    >
      {sessionExpired && (
        <>
          <p className="notice">
            Phiên đã hết hạn. Đăng nhập lại cùng tài khoản để tiếp tục; nội dung
            nhập được giữ trong trang này.
          </p>
          <Login onLogin={resume} />
        </>
      )}
      <div hidden={sessionExpired || !access.canRead}>
        <h2 className="sr-only">Lịch và điểm danh</h2>
        {/* The month and its sessions first; setting up the week and one-off sessions are occasional, so they sit
            in the "⋯" menu (design decisions 2026-12-09, round 3, Q6). */}
        <div className="sessions-bar">
          <MonthStepper
            label="Tháng xem buổi"
            value={month}
            disabled={loading || busy}
            onChange={showMonth}
          />
          <Menu
            label="Lịch tuần và tạo buổi"
            className="sessions-more"
            // A labelled button, not a second bare icon next to the class's "⋯" (round 4, Q18).
            trigger={
              <>
                <CalendarPlus size={20} aria-hidden="true" />
                <span>Tạo buổi</span>
              </>
            }
          >
            <button
              type="button"
              disabled={!access.canWrite || !!form || loading}
              onClick={() => setForm({ kind: "schedule" })}
            >
              Thiết lập lịch tuần
            </button>
            <button
              type="button"
              disabled={!access.canWrite || !!form}
              onClick={() => setForm({ kind: "session" })}
            >
              Tạo buổi riêng / học bù
            </button>
            <button
              type="button"
              disabled={!access.canWrite || loading || busy || !schedule.version}
              onClick={() => void generate()}
            >
              Tạo buổi theo lịch tháng này
            </button>
          </Menu>
        </div>
        {!access.canWrite && (
          <p className="notice">
            Quyền sử dụng đã hết hạn. Chỉ xem lịch và điểm danh đã lưu; nội dung
            nhập chưa lưu vẫn được giữ.
          </p>
        )}
        <ul className="schedule-inline" aria-label="Lịch tuần đã lưu">
          {schedule.slots.map((slot, index) => (
            <li key={index}>
              {weekDays[slot.dayOfWeek]} · {slot.startTime.slice(0, 5)}–
              {slot.endTime.slice(0, 5)}
            </li>
          ))}
        </ul>

        {form && (
          <Popup
            open
            wide={form.kind === "schedule"}
            variant={form.kind === "schedule" ? "center" : "side"}
            title={
              form.kind === "schedule"
                ? "Thiết lập lịch tuần"
                : "Tạo buổi riêng / học bù"
            }
            onOpenChange={(next) => {
              if (!next) setForm(null);
            }}
            locked={formLocked}
            suspended={sessionExpired || !access.canRead}
            footer={
              <button
                type="button"
                disabled={loading || busy}
                onClick={() => void load(range)}
              >
                Tải lại lịch và buổi
              </button>
            }
          >
            {form.kind === "schedule" && (
              <ScheduleForm
                classId={classroom.id}
                schedule={schedule}
                canWrite={access.canWrite}
                onSaved={saved}
                onCancel={() => setForm(null)}
                onDenied={denied}
                onLockChange={setFormLocked}
              />
            )}
            {form.kind === "session" && (
              <SessionForm
                classId={classroom.id}
                sessions={sessions}
                source={form.source}
                canWrite={access.canWrite}
                onSaved={saved}
                onCancel={() => setForm(null)}
                onDenied={denied}
                onLockChange={setFormLocked}
              />
            )}
          </Popup>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {loading && <p role="status">Đang tải lịch và buổi…</p>}
        {busy && <p role="status">Đang tạo buổi…</p>}
        {/* Only when something is missing: an all-clear note is noise on a phone. */}
        {missing.length > 0 && (
        <aside
          className="missing-attendance"
          aria-label="Nhắc điểm danh trước tổng kết"
        >
          <p>Còn {missing.length} lượt chưa điểm danh trước tổng kết.</p>
          <ul>
            {missing.map((m) => (
              <li key={`${m.sessionId}-${m.studentId}`}>
                <button onClick={() => setSelectedId(m.sessionId)}>
                  {formatDate(m.date)} · {m.startTime.slice(0, 5)} · {m.name} ·
                  Chưa điểm danh
                </button>
              </li>
            ))}
          </ul>
        </aside>
        )}
        <div className="sessions-split">
          <div className="sessions-pane">
            <ul className="session-list" aria-label="Buổi học đã lưu">
              {sessions.map((s) => (
                <li key={s.id}>
                  <button
                    className="session-item"
                    data-status={s.status}
                    aria-pressed={selectedId === s.id}
                    aria-label={sessionLabel(s)}
                    onClick={() => setSelectedId(s.id)}
                  >
                    <span className="si-day">
                      <b>{s.date.slice(8, 10)}</b>
                      <small>
                        {shortDays[new Date(`${s.date}T00:00:00`).getDay()]}
                      </small>
                    </span>
                    <span className="si-main">
                      <span className="si-time">
                        {s.startTime.slice(0, 5)}–{s.endTime.slice(0, 5)}
                      </span>
                      <small>{rowDetail(s, counts.get(s.id))}</small>
                    </span>
                    <span className="si-badges">
                      {s.kind === "makeup" && (
                        <span className="si-badge makeup">Học bù</span>
                      )}
                      <span className={`si-badge ${s.status}`}>
                        {sessionStatusNames[s.status]}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {!loading && !error && sessions.length === 0 && (
              <div className="empty">
                <p>Chưa có buổi trong tháng {formatMonth(month)}.</p>
                {access.canWrite && !schedule.slots.length && (
                  <button
                    className="primary"
                    disabled={!!form}
                    onClick={() => setForm({ kind: "schedule" })}
                  >
                    Đặt lịch tuần cho lớp
                  </button>
                )}
                {access.canWrite && schedule.slots.length > 0 && (
                  <button
                    className="primary"
                    disabled={!!form || busy}
                    onClick={() => void generate()}
                  >
                    Tạo buổi theo lịch tháng này
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="sessions-pane sessions-detail">
            {!selected && sessions.length > 0 && !phone && (
              <p className="sessions-hint">
                Chọn một buổi để đổi trạng thái và điểm danh.
              </p>
            )}
            {selected && !phone && detail(selected)}
          </div>
        </div>
        {selected && phone && (
          <Popup
            open
            variant="side"
            title={`${sessionLabel(selected)}${selected.kind === "makeup" ? " · Học bù" : ""}`}
            onOpenChange={(next) => {
              if (!next) setSelectedId(null);
            }}
          >
            {detail(selected)}
          </Popup>
        )}
      </div>
      {!access.canRead && !sessionExpired && (
        <p role="alert" className="error">
          Tài khoản hiện không được truy cập lịch và điểm danh.
        </p>
      )}
    </section>
  );

  function detail(selected: ClassSession) {
    return (
              <section className="selected-session">
                <h3>
                  {sessionLabel(selected)}
                  {selected.kind === "makeup" ? " · Học bù" : ""}
                </h3>
                {/* Sibling keys must differ: with one shared key, switching sessions kept the old form beside the new one. */}
                <SessionStatusForm
                  key={`status:${selected.id}`}
                  classId={classroom.id}
                  session={selected}
                  canWrite={access.canWrite}
                  onSaved={() => {
                    void load(appliedRange);
                    onChanged?.();
                  }}
                  onDenied={denied}
                />
                {selected.status === "cancelled" && (
                  <button
                    disabled={!access.canWrite || !!form}
                    onClick={() => {
                      // On a phone the session sheet makes way for the make-up form.
                      if (phone) setSelectedId(null);
                      setForm({ kind: "session", source: selected });
                    }}
                  >
                    Tạo học bù cho buổi này
                  </button>
                )}
                <AttendanceBoard
                  key={`board:${selected.id}`}
                  classId={classroom.id}
                  session={selected}
                  canWrite={access.canWrite}
                  onChanged={() => {
                    void load(appliedRange);
                    onChanged?.();
                  }}
                  onDenied={denied}
                />
              </section>
    );
  }
}

// What a row says under the time: who came for a held session, why a cancelled one did not happen, the class size otherwise.
function rowDetail(s: ClassSession, count?: { present: number; students: number }) {
  if (s.status === "cancelled") return s.reason ? `Nghỉ: ${s.reason}` : "Đã nghỉ";
  if (!count) return "";
  return s.status === "held"
    ? `${count.present}/${count.students} có mặt`
    : `${count.students} học sinh`;
}
