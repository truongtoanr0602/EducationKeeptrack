import { useEffect, useRef, useState, type ReactNode } from "react";
import { CalendarDays, ChevronDown, Plus, X } from "lucide-react";
import { weekDays } from "./session-api";
import {
  clashText,
  clashesOf,
  type Clash,
  clashingIndexes,
  loadOtherSchedules,
  otherSlots,
  slotText,
  type OtherSchedule,
} from "./schedule-overlap";
import { MonthPreview } from "./MonthPreview";
import { WeekCalendar } from "./WeekCalendar";
import {
  addSlots,
  durations,
  endFor,
  hhmm,
  nextSlot,
  slotProblems,
  sortSlots,
  startChips,
  toMinutes,
  weekOrder,
  type Slot,
} from "./schedule-calendar";
import { cn } from "./ui/cn";

/**
 * The weekly schedule editor (design-system MASTER §8), shared by class creation and the schedule form.
 *
 * - One row per weekday. Ticking a day adds it at the default time straight away: no "add" step to forget. Each row
 *   can then get its own times, and a day can hold several slots (a stored schedule may already have them).
 * - The default time (start chips + duration chips) is set once; "Đặt giờ này cho các ngày đã chọn" copies it.
 * - From 1024px the week calendar sits beside the form and stays in view; below, a strip at the bottom summarises the
 *   week and opens the calendar in place. Overlaps with other classes show on the row too, not only on the calendar.
 *
 * `onPendingChange(true)` means a row has a problem (invalid time, overlap inside the class): the host refuses to
 * save until it is fixed.
 */
export function ScheduleEditor({
  slots,
  onSlotsChange,
  effectiveFrom,
  onEffectiveFromChange,
  disabled,
  weeks,
  emptyHint,
  onPendingChange,
  exceptClassId,
  children,
}: {
  slots: Slot[];
  onSlotsChange: (slots: Slot[]) => void;
  effectiveFrom: string;
  onEffectiveFromChange: (date: string) => void;
  disabled?: boolean;
  /** How many weeks the month preview shows; the creation flow passes the number of weeks it will generate. */
  weeks?: number;
  emptyHint: string;
  onPendingChange?: (pending: boolean) => void;
  /** The class being edited, when it already exists: its own schedule is not shown as "another class". */
  exceptClassId?: string | null;
  /** Extra fields shown under the day rows (fee, number of weeks). */
  children?: ReactNode;
}) {
  const [start, setStart] = useState("18:00");
  const [duration, setDuration] = useState(90);
  const [customStart, setCustomStart] = useState(false);
  const [peek, setPeek] = useState(false);
  // The day turned off last can be brought back once, with its times.
  const [removed, setRemoved] = useState<{ day: number; slots: Slot[] } | null>(null);
  const rows = useRef(new Map<number, HTMLInputElement | null>());
  // The other classes' schedules are only a hint: when they cannot be read the editor works without them.
  const [others, setOthers] = useState<OtherSchedule[]>([]);
  const [othersFailed, setOthersFailed] = useState(false);
  useEffect(() => {
    let active = true;
    loadOtherSchedules(exceptClassId).then(
      (list) => {
        if (!active) return;
        setOthers(list);
        setOthersFailed(false);
      },
      () => active && setOthersFailed(true),
    );
    return () => {
      active = false;
    };
  }, [exceptClassId]);
  // While the week strip is open, Escape closes it and not the popup or create dialog around it. The popup library
  // listens on the document in the capture phase, so this has to be earlier still: the window, capturing.
  useEffect(() => {
    if (!peek) return;
    const close = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setPeek(false);
    };
    window.addEventListener("keydown", close, true);
    return () => window.removeEventListener("keydown", close, true);
  }, [peek]);
  const otherList = otherSlots(others);
  const clashing = clashingIndexes(slots, otherList);
  const problems = slotProblems(slots);
  const pending = problems.size > 0;
  useEffect(() => {
    onPendingChange?.(pending);
  }, [pending, onPendingChange]);

  const end = endFor(start, duration);
  const indexed = slots.map((slot, index) => ({ slot, index }));
  const change = (next: Slot[]) => {
    setRemoved(null);
    onSlotsChange(next);
  };
  function toggleDay(day: number) {
    const own = slots.filter((s) => s.dayOfWeek === day);
    if (own.length > 0) {
      change(slots.filter((s) => s.dayOfWeek !== day));
      // Any day turned off can be brought back with its own times: a stray tap while scrolling is easy.
      setRemoved({ day, slots: own });
      return;
    }
    if (!end) return;
    change(sortSlots([...slots, { dayOfWeek: day, startTime: start, endTime: end }]));
  }
  function setTime(index: number, field: "startTime" | "endTime", value: string) {
    const slot = slots[index];
    // Moving the start keeps the length, which is what a teacher means by "move to 18:30".
    if (field === "startTime") {
      const length =
        (toMinutes(slot.endTime) ?? 0) - (toMinutes(slot.startTime) ?? 0);
      const moved = length > 0 ? endFor(value, length) : null;
      change(
        slots.map((s, i) =>
          i === index ? { ...s, startTime: value, endTime: moved ?? s.endTime } : s,
        ),
      );
    } else change(slots.map((s, i) => (i === index ? { ...s, endTime: value } : s)));
  }
  function addTime(day: number) {
    const slot = nextSlot(slots, day, start, duration);
    if (slot) change(sortSlots([...slots, slot]));
  }
  function applyDefault() {
    if (!end) return;
    change(
      slots.map((s) =>
        slots.filter((o) => o.dayOfWeek === s.dayOfWeek).length === 1
          ? { ...s, startTime: start, endTime: end }
          : s,
      ),
    );
  }
  function drawn(day: number, from: string, to: string) {
    const result = addSlots(slots, [day], from, to);
    if (!("error" in result)) change(result.slots);
  }
  const chosenDays = new Set(slots.map((s) => s.dayOfWeek));
  const summary =
    slots.length === 0
      ? "Chưa có buổi nào trong tuần"
      : `${slots.length} buổi/tuần · ${sortSlots(slots).map(slotText).join(", ")}`;

  const calendar = (
    <>
      <WeekCalendar
        slots={slots}
        selected={null}
        onSelect={(index) => {
          setPeek(false);
          rows.current.get(index)?.focus();
        }}
        onDraw={drawn}
        disabled={disabled}
        others={otherList}
        clashing={clashing}
      />
      {othersFailed && (
        <p className="muted">
          Không tải được lịch các lớp khác nên chưa kiểm tra được trùng giờ.
        </p>
      )}
      {others.length > 0 && (
        <details className="other-schedules">
          <summary>
            Lịch các lớp khác ({others.length} lớp, màu xám trên lưới)
          </summary>
          <ul>
            {others.map((o) => (
              <li key={o.classId}>
                <strong>{o.className}</strong>:{" "}
                {o.slots.map(slotText).join(", ")}
              </li>
            ))}
          </ul>
        </details>
      )}
      <MonthPreview slots={slots} effectiveFrom={effectiveFrom} weeks={weeks} />
    </>
  );

  return (
    <div className="schedule-layout">
      <div className="schedule-main">
        <div className="field">
          <label htmlFor="schedule-effective">Lịch áp dụng từ ngày</label>
          <input
            id="schedule-effective"
            type="date"
            value={effectiveFrom}
            disabled={disabled}
            onChange={(e) => onEffectiveFromChange(e.target.value)}
          />
        </div>

        <fieldset className="schedule-default" disabled={disabled}>
          <legend>Giờ học thường dùng</legend>
          <div className="time-chips" role="group" aria-label="Giờ bắt đầu thường dùng">
            {startChips.map((time) => (
              <button
                type="button"
                key={time}
                className="chip"
                aria-pressed={!customStart && start === time}
                onClick={() => {
                  setCustomStart(false);
                  setStart(time);
                }}
              >
                {time}
              </button>
            ))}
            <button
              type="button"
              className="chip"
              aria-pressed={customStart || !startChips.includes(start as (typeof startChips)[number])}
              onClick={() => setCustomStart(true)}
            >
              Giờ khác
            </button>
          </div>
          {(customStart || !startChips.includes(start as (typeof startChips)[number])) && (
            <label className="field">
              Giờ bắt đầu khác
              <input
                type="time"
                step={900}
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
          )}
          <div className="duration-chips" role="group" aria-label="Thời lượng">
            {durations.map((minutes) => (
              <button
                type="button"
                key={minutes}
                className="chip"
                aria-pressed={duration === minutes}
                onClick={() => setDuration(minutes)}
              >
                {minutes} phút
              </button>
            ))}
          </div>
          <p className="hint">
            {end
              ? `Ngày mới chọn sẽ học ${start}–${end}.`
              : "Giờ học này kéo qua nửa đêm; chọn giờ sớm hơn."}
          </p>
          {slots.length > 0 && end && (
            <button type="button" onClick={applyDefault}>
              Đặt giờ {start}–{end} cho các ngày đã chọn
            </button>
          )}
        </fieldset>

        <div className="day-rows" role="group" aria-label="Ngày học trong tuần">
          {weekOrder.map((day) => {
            const own = indexed.filter(({ slot }) => slot.dayOfWeek === day);
            const on = own.length > 0;
            return (
              <div
                key={day}
                role="group"
                aria-label={weekDays[day]}
                className={cn("day-row", on && "is-on")}
              >
                <button
                  type="button"
                  className="day-toggle"
                  aria-pressed={on}
                  disabled={disabled || (!on && !end)}
                  onClick={() => toggleDay(day)}
                >
                  <span className="day-check" aria-hidden="true" />
                  {weekDays[day]}
                </button>
                {on && (
                  <div className="day-slots">
                    {own.map(({ slot, index }, n) => (
                      <div key={index} className="day-slot">
                        <div className="day-times">
                          <label>
                            {n === 0 ? "Bắt đầu" : `Bắt đầu (${n + 1})`}
                            <input
                              ref={(el) => {
                                rows.current.set(index, el);
                              }}
                              type="time"
                              step={900}
                              value={hhmm(slot.startTime)}
                              disabled={disabled}
                              aria-invalid={problems.has(index) || undefined}
                              onChange={(e) => setTime(index, "startTime", e.target.value)}
                            />
                          </label>
                          <label>
                            {n === 0 ? "Kết thúc" : `Kết thúc (${n + 1})`}
                            <input
                              type="time"
                              step={900}
                              value={hhmm(slot.endTime)}
                              disabled={disabled}
                              aria-invalid={problems.has(index) || undefined}
                              onChange={(e) => setTime(index, "endTime", e.target.value)}
                            />
                          </label>
                          {own.length > 1 && (
                            <button
                              type="button"
                              className="icon-only"
                              disabled={disabled}
                              aria-label={`Bỏ khung ${hhmm(slot.startTime)}–${hhmm(slot.endTime)} ${weekDays[day]}`}
                              onClick={() => change(slots.filter((_, i) => i !== index))}
                            >
                              <X size={18} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        {problems.has(index) && (
                          <p className="field-error" role="alert">
                            {problems.get(index)}
                          </p>
                        )}
                        {!problems.has(index) && clashing.has(index) && (
                          <ClashNote clashes={clashesOf(slot, otherList)} />
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      className="add-time"
                      disabled={disabled}
                      onClick={() => addTime(day)}
                    >
                      <Plus size={16} aria-hidden="true" /> Thêm giờ{" "}
                      {weekDays[day]}
                    </button>
                  </div>
                )}
                {removed?.day === day && (
                  <p className="day-undo" role="status">
                    {removed.slots.length > 1
                      ? `Đã bỏ ${removed.slots.length} khung giờ ${weekDays[day]}.`
                      : `Đã bỏ ${weekDays[day]} (${removed.slots.map(slotText).join(", ")}).`}{" "}
                    <button
                      type="button"
                      onClick={() => {
                        onSlotsChange(sortSlots([...slots, ...removed.slots]));
                        setRemoved(null);
                      }}
                    >
                      Hoàn tác
                    </button>
                  </p>
                )}
              </div>
            );
          })}
        </div>
        {slots.length === 0 && <p className="muted">{emptyHint}</p>}
        {children}
      </div>

      <aside className={cn("schedule-aside", peek && "is-open")} aria-label="Lịch tuần">
        <button
          type="button"
          className="schedule-peek"
          aria-expanded={peek}
          onClick={() => setPeek(!peek)}
        >
          <CalendarDays size={20} aria-hidden="true" />
          <span className="schedule-peek-text">
            <b>{peek ? "Ẩn lịch tuần" : "Xem lịch tuần"}</b>
            <small>
              {summary}
              {clashing.size > 0 && ` · ${clashing.size} trùng lớp khác`}
            </small>
          </span>
          <ChevronDown size={20} aria-hidden="true" className="schedule-peek-chevron" />
        </button>
        <div className="schedule-aside-body">
          <p className="schedule-aside-summary" aria-live="polite">
            {summary}
            {clashing.size > 0 && ` · ${clashing.size} khung trùng lớp khác`}
          </p>
          {calendar}
        </div>
      </aside>
    </div>
  );
}

/**
 * The overlap warning under a row. Two classes are named in the sentence; any more are counted and listed on
 * request, so a teacher with many classes at the same hour does not get a wall of text.
 */
function ClashNote({ clashes }: { clashes: Clash[] }) {
  const shown = clashes.slice(0, 2);
  const rest = clashes.slice(2);
  return (
    <div className="warn clash-note" role="status">
      <p>
        {shown.map(clashText).join("; ")}
        {rest.length > 0 && ` và ${rest.length} lớp khác`}. Vẫn lưu được nếu
        bạn dạy ghép.
      </p>
      {rest.length > 0 && (
        <details>
          <summary>Xem {rest.length} lớp khác</summary>
          <ul>
            {rest.map((clash, i) => (
              <li key={i}>{clashText(clash)}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
