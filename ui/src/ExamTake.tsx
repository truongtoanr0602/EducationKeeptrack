import { Check, ChevronLeft, ChevronRight, CircleDashed, PencilLine, Star, WifiOff, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { api, ApiError } from "./api";
import { stemParts, type FillMode, type QuestionType } from "./bank-api";
import { sanitizeStem } from "./rich-stem";
import { attemptOver, retryable, TakeQueue, type SaveState } from "./take-queue";
import "./bank.css";
import "./rich-stem.css";

// The student's exam page (ADR 0006): reached by link, no account. Big targets, one question per screen.
type Entry = {
  title: string;
  status: string;
  durationMinutes: number | null;
  questionCount: number;
  students: { id: string; name: string }[];
};
type TakeOption = { key: string; text: string; imageUrl: string | null };
type TakeItem = {
  order: number;
  number: number;
  type: QuestionType;
  stem: string;
  stemImageUrl: string | null;
  blanks: number;
  options: TakeOption[];
  points: number;
  fillMode: FillMode;
  /** How many options a multiple-choice question wants ticked; the keys themselves are never sent. */
  choose: number | null;
  stemHtml: string;
  audioUrl: string | null;
};
type ResultItem = {
  number: number;
  type: QuestionType;
  stem: string;
  stemImageUrl: string | null;
  given: string[] | null;
  correct: boolean;
  answer: string[];
  points: number;
  score: number;
  /** An essay is graded once the teacher has given it points. */
  graded: boolean;
  comment: string | null;
};
type Attempt = {
  title: string;
  examStatus: string;
  attemptStatus: "none" | "in_progress" | "submitted" | "auto_submitted";
  studentName: string;
  /** Which attempt this is: answers kept on the device belong to one student and one attempt (#85). */
  studentId: string;
  attemptNo: number;
  deadline: string | null;
  now: string;
  total: number;
  answered: number;
  items: TakeItem[] | null;
  answers: Record<string, string[]> | null;
  result: {
    correct: number;
    total: number;
    score: number;
    maxScore: number;
    pendingEssays: number;
    items: ResultItem[];
  } | null;
};

const message = (e: unknown, fallback: string) => {
  if (e instanceof ApiError)
    return e.errors
      ? (Object.values(e.errors).flat()[0] ?? e.message)
      : e.message;
  return fallback;
};

export function ExamTake({ token }: { token: string }) {
  const base = `/exam-take/${token}`;
  const [entry, setEntry] = useState<Entry | null>(null);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Lives above the attempt view, which a reload replaces, so the answers waiting to be sent are not lost with it.
  const [queue] = useState(() => new TakeQueue(base, token));
  useEffect(() => queue.start(), [queue]);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setEntry(await api<Entry>(base));
      try {
        setAttempt(await api<Attempt>(`${base}/attempt`));
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 401)) throw e;
        setAttempt(null);
      }
      setError("");
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 404
          ? "Không tìm thấy bài kiểm tra. Em kiểm tra lại đường link nhé."
          : message(e, "Không tải được bài. Em thử lại nhé."),
      );
    } finally {
      setLoading(false);
    }
  }, [base]);
  useEffect(() => {
    document.title = "Làm bài kiểm tra";
    void load();
  }, [load]);

  return (
    <main className="take" lang="vi">
      <header className="take-header">
        <span className="take-brand" aria-hidden="true">
          <PencilLine size={22} />
        </span>
        <h1>{attempt?.title ?? entry?.title ?? "Bài kiểm tra"}</h1>
      </header>
      {loading && <p role="status">Đang tải…</p>}
      {error && (
        <div className="take-card">
          <p className="error" role="alert">
            {error}
          </p>
          <button className="primary" onClick={() => void load()}>
            Thử lại
          </button>
        </div>
      )}
      {!loading && !error && entry && !attempt && (
        <Join base={base} entry={entry} onJoined={setAttempt} />
      )}
      {!loading && !error && attempt && (
        <AttemptView
          key={`${attempt.studentId}:${attempt.attemptNo}`}
          base={base}
          attempt={attempt}
          queue={queue}
          onChange={setAttempt}
          onExpired={() => void load()}
        />
      )}
    </main>
  );
}

function Join({
  base,
  entry,
  onJoined,
}: {
  base: string;
  entry: Entry;
  onJoined: (a: Attempt) => void;
}) {
  const [student, setStudent] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = entry.status === "open";
  if (!open && entry.students.length === 0)
    return (
      <div className="take-card">
        <p>
          Bài kiểm tra đã đóng. Khi thầy cô cho xem kết quả, em mở lại đường
          link này, chọn tên và nhập mã để xem nhé.
        </p>
      </div>
    );
  async function join() {
    if (!student) return;
    setBusy(true);
    setError("");
    try {
      onJoined(
        await api<Attempt>(`${base}/join`, "POST", {
          studentId: student.id,
          code,
        }),
      );
    } catch (e) {
      setError(message(e, "Chưa vào được bài. Em thử lại nhé."));
      setCode("");
    } finally {
      setBusy(false);
    }
  }
  if (!student)
    return (
      <section className="take-card" aria-label="Chọn tên">
        <p className="take-lead">
          {open
            ? `${entry.questionCount} câu${entry.durationMinutes ? ` · ${entry.durationMinutes} phút` : ""}. Em bấm vào tên của mình nhé.`
            : "Thầy cô đã cho xem kết quả. Em bấm vào tên của mình rồi nhập mã nhé."}
        </p>
        <ul className="take-names">
          {entry.students.map((s) => (
            <li key={s.id}>
              <button onClick={() => setStudent(s)}>{s.name}</button>
            </li>
          ))}
        </ul>
      </section>
    );
  return (
    <form
      className="take-card"
      aria-label="Nhập mã vào bài"
      onSubmit={(e) => {
        e.preventDefault();
        void join();
      }}
    >
      <p className="take-lead">
        Chào <strong>{student.name}</strong>! Em nhập mã 4 số thầy cô đưa cho
        em.
      </p>
      <label className="take-code">
        Mã vào bài
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{4}"
          maxLength={4}
          required
          autoFocus
          value={code}
          onChange={(e) =>
            setCode(e.target.value.replace(/\D/g, "").slice(0, 4))
          }
          disabled={busy}
        />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="take-actions">
        <button
          type="button"
          onClick={() => {
            setStudent(null);
            setCode("");
            setError("");
          }}
          disabled={busy}
        >
          Không phải em
        </button>
        <button className="primary" disabled={busy || code.length !== 4}>
          {open ? "Vào làm bài" : "Xem kết quả"}
        </button>
      </div>
    </form>
  );
}

function useCountdown(deadline: string | null, serverNow: string) {
  const offset = useMemo(() => Date.parse(serverNow) - Date.now(), [serverNow]);
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!deadline) return;
    const tick = () =>
      setLeft(Math.max(0, Date.parse(deadline) - (Date.now() + offset)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [deadline, offset]);
  return left;
}

type Beat = { attemptStatus: string; attemptNo: number; deadline: string | null; now: string };

/**
 * Nhịp tim (#88): every 30 seconds while the page shows, and as soon as it shows again, the page tells the server it is
 * still here. The answer carries the deadline and the server's time, so an extension (#87) reaches the clock without
 * a reload. A failed beat is ignored; a closed session or a finished attempt reloads the attempt.
 */
function useHeartbeat(base: string, active: boolean, onBeat: (beat: Beat) => void, onOver: () => void) {
  const latest = useRef({ onBeat, onOver });
  latest.current = { onBeat, onOver };
  useEffect(() => {
    if (!active) return;
    let gone = false;
    const beat = () => {
      if (document.visibilityState !== "visible") return;
      api<Beat>(`${base}/attempt/heartbeat`, "POST", {}).then(
        (b) => {
          if (gone) return;
          if (b.attemptStatus !== "in_progress") latest.current.onOver();
          else latest.current.onBeat(b);
        },
        (e) => !gone && attemptOver(e) && latest.current.onOver(),
      );
    };
    const timer = window.setInterval(beat, 30000);
    const shown = () => document.visibilityState === "visible" && beat();
    document.addEventListener("visibilitychange", shown);
    return () => {
      gone = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", shown);
    };
  }, [base, active]);
}

/** Whether the browser says it is online; the page keeps working either way. */
function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/** Keeps the screen on while the child works (a parent's phone locks itself); asked again when the page shows again. */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    type Lock = { release: () => Promise<void> };
    const wake = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Lock> } }).wakeLock;
    if (!wake) return;
    let lock: Lock | null = null;
    let gone = false;
    const ask = () => {
      if (document.visibilityState !== "visible") return;
      wake.request("screen").then(
        (l) => (gone ? void l.release().catch(() => {}) : (lock = l)),
        () => {},
      );
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => {});
    };
  }, [active]);
}

function AttemptView({
  base,
  attempt,
  queue,
  onChange,
  onExpired,
}: {
  base: string;
  attempt: Attempt;
  queue: TakeQueue;
  onChange: (a: Attempt) => void;
  onExpired: () => void;
}) {
  const running =
    attempt.attemptStatus === "in_progress" && attempt.items !== null;
  const items = attempt.items ?? [];
  const [index, setIndex] = useState(0);
  // Answers still waiting on this device are laid over the server's and sent first (#85).
  const [answers, setAnswers] = useState<Record<string, string[]>>(() =>
    running ? queue.bind(attempt.studentId, attempt.attemptNo, attempt.answers ?? {}) : (attempt.answers ?? {}),
  );
  const [saving, setSaving] = useState<SaveState>(queue.state);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const online = useOnline();
  useWakeLock(running);
  useEffect(() => {
    if (!running) {
      // Submitted and stored: nothing is kept on the device for it.
      queue.clear();
      return;
    }
    queue.onClosed = onExpired;
    const off = queue.subscribe(() => setSaving(queue.state));
    return () => {
      off();
      queue.onClosed = () => {};
    };
  }, [queue, running, onExpired]);
  // The deadline can move while the page is open (Gia hạn, #87): the heartbeat brings the current one.
  const [clock, setClock] = useState({ deadline: attempt.deadline, now: attempt.now });
  useEffect(() => setClock({ deadline: attempt.deadline, now: attempt.now }), [attempt.deadline, attempt.now]);
  useHeartbeat(base, running, (b) => setClock({ deadline: b.deadline, now: b.now }), onExpired);
  const left = useCountdown(clock.deadline, clock.now);
  // Time is up: submit once, with what still waits; the server allows a short grace for it (#85).
  const expired = useRef(false);
  useEffect(() => {
    if (running && left === 0 && !expired.current) {
      expired.current = true;
      void submit(true);
    }
  }, [running, left]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!running)
    return (
      <section className="take-card take-done" aria-label="Đã nộp bài">
        <p className="take-big" aria-hidden="true">
          <Star size={48} fill="currentColor" />
        </p>
        <h2>Em đã nộp bài, giỏi lắm {attempt.studentName}!</h2>
        {attempt.attemptStatus === "auto_submitted" && (
          <p>Bài được nộp tự động khi hết giờ hoặc khi thầy cô đóng bài.</p>
        )}
        {!attempt.result && (
          <p>Thầy cô sẽ xem bài và cho em biết kết quả sau nhé.</p>
        )}
        {attempt.result && <ResultList result={attempt.result} />}
      </section>
    );

  const item = items[index];
  const answered = items.filter((x) =>
    (answers[String(x.order)] ?? []).some((v) => v),
  ).length;
  function save(order: number, values: string[]) {
    setAnswers((a) => ({ ...a, [String(order)]: values }));
    queue.put(order, values);
  }
  function draft(order: number, values: string[]) {
    queue.keep(order, values);
  }
  // Submitting takes the waiting answers along and is safe to repeat. When time ran out it keeps trying on its own.
  async function submit(automatic = false, delay = 1000, dropped = false): Promise<void> {
    setBusy(true);
    queue.pause();
    try {
      const done = await api<Attempt>(`${base}/attempt/submit`, "POST", { answers: queue.waiting() });
      queue.clear();
      setConfirming(false);
      onChange(done);
    } catch (e) {
      // A waiting answer the server refuses as malformed would refuse every submit: drop it and submit what was saved.
      if (!dropped && e instanceof ApiError && e.errors?.answers) {
        queue.drop();
        return submit(automatic, delay, true);
      }
      const { again, after } = retryable(e);
      if (!again || attemptOver(e)) {
        queue.resume();
        setConfirming(false);
        onExpired();
        return;
      }
      if (automatic) {
        setSubmitError("Hết giờ. Bài đang được nộp, em chờ một chút nhé.");
        await new Promise((r) => window.setTimeout(r, after ?? delay));
        return submit(true, Math.min(30_000, delay * 2));
      }
      queue.resume();
      setSubmitError("Chưa nộp được vì mạng. Bài vẫn được giữ trong máy, em bấm Nộp bài lại nhé.");
    } finally {
      setBusy(false);
    }
  }
  const minutes = left === null ? null : Math.floor(left / 60000);
  const seconds = left === null ? null : Math.floor((left % 60000) / 1000);
  return (
    <section className="take-card" aria-label="Làm bài">
      <div className="take-status">
        <span>{attempt.studentName}</span>
        <span>
          Đã làm {answered}/{items.length}
        </span>
        {left !== null && (
          <span
            className={left < 60000 ? "take-timer warn" : "take-timer"}
            role="timer"
            aria-live="off"
          >
            ⏱ {minutes}:{String(seconds).padStart(2, "0")}
          </span>
        )}
      </div>
      <nav className="take-dots" aria-label="Chọn câu">
        {items.map((x, i) => (
          <button
            key={x.order}
            aria-current={i === index ? "step" : undefined}
            className={
              (answers[String(x.order)] ?? []).some((v) => v)
                ? "done"
                : undefined
            }
            onClick={() => setIndex(i)}
          >
            {x.number}
          </button>
        ))}
      </nav>
      {!online && (
        <p className="take-offline" role="alert">
          <WifiOff size={18} aria-hidden="true" /> Máy đang mất mạng, bài vẫn được giữ trong máy.
        </p>
      )}
      {item && (
        <QuestionView
          key={item.order}
          item={item}
          value={answers[String(item.order)] ?? []}
          onChange={(values) => save(item.order, values)}
          onDraft={(values) => draft(item.order, values)}
        />
      )}
      <p className="take-saving" role="status">
        {saving === "saving"
          ? "Đang lưu…"
          : saving === "saved"
            ? <><Check size={16} aria-hidden="true" /> Đã lưu</>
            : saving === "retrying"
              ? "Chưa lưu được, đang thử lại…"
              : ""}
      </p>
      {submitError && !confirming && (
        <p className="error" role="alert">
          {submitError}
        </p>
      )}
      <div className="take-actions">
        <button disabled={index === 0} onClick={() => setIndex(index - 1)}>
          <ChevronLeft size={18} aria-hidden="true" /> Câu trước
        </button>
        {index < items.length - 1 ? (
          <button className="primary" onClick={() => setIndex(index + 1)}>
            Câu sau <ChevronRight size={18} aria-hidden="true" />
          </button>
        ) : (
          <button className="primary" onClick={() => setConfirming(true)}>
            Nộp bài
          </button>
        )}
      </div>
      {confirming && (
        <div className="take-confirm" role="alertdialog" aria-label="Nộp bài">
          <p>
            {answered < items.length
              ? `Em còn ${items.length - answered} câu chưa làm. `
              : "Em đã làm hết các câu. "}
            Em nộp bài nhé? Nộp rồi thì không sửa được nữa.
          </p>
          {submitError && (
            <p className="error" role="alert">
              {submitError}
            </p>
          )}
          <div className="take-actions">
            <button onClick={() => setConfirming(false)} disabled={busy}>
              Làm tiếp
            </button>
            <button
              className="primary"
              onClick={() => void submit()}
              disabled={busy}
            >
              Nộp bài
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

const points = (value: number) =>
  value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });

/** Saves what the child types a moment after the last key, and at once when the field is left or the question changes. */
function useLateSave(onChange: (values: string[]) => void, onDraft?: (values: string[]) => void) {
  const latest = useRef<string[] | null>(null);
  const timer = useRef<number | null>(null);
  const send = useRef(onChange);
  send.current = onChange;
  const flush = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    if (latest.current) send.current(latest.current);
    latest.current = null;
  }, []);
  useEffect(() => flush, [flush]);
  return {
    queue(values: string[]) {
      latest.current = values;
      // Kept on the device at once, so text typed just before the tab closes is not lost (#85).
      onDraft?.(values);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 600);
    },
    flush,
  };
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** A stem kept as plain text: line breaks and {{n}} markers become the same markup a rich stem has. */
const plainToHtml = (text: string) =>
  escapeHtml(text)
    .replace(/\n/g, "<br>")
    .replace(
      /\{\{(\d+)\}\}/g,
      '<span class="blank" data-blank="$1">{{$1}}</span>',
    );

/** The stem of a typed fill-in with a real input in place of each blank. The text keeps its formatting; only the blanks are replaced. */
function TypedStem({
  item,
  value,
  onType,
  onLeave,
}: {
  item: TakeItem;
  value: string[];
  onType: (n: number, text: string) => void;
  onLeave: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [slots, setSlots] = useState<{ n: number; el: HTMLElement }[]>([]);
  const html = useMemo(
    () => sanitizeStem(item.stemHtml || plainToHtml(item.stem)),
    [item.stemHtml, item.stem],
  );
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    el.innerHTML = html;
    const found = [...el.querySelectorAll<HTMLElement>("span[data-blank]")].map(
      (span) => {
        span.textContent = "";
        span.classList.add("blank-slot");
        return { n: Number(span.dataset.blank), el: span };
      },
    );
    setSlots(found);
  }, [html]);
  return (
    <>
      <div className="take-stem rich-stem" ref={root} />
      {slots.map(({ n, el }) =>
        createPortal(
          <input
            className="blank-input"
            aria-label={`Chỗ trống ${n}`}
            maxLength={100}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={value[n - 1] ?? ""}
            onChange={(e) => onType(n, e.target.value)}
            onBlur={onLeave}
          />,
          el,
          `blank-${n}`,
        ),
      )}
    </>
  );
}

function QuestionView({
  item,
  value,
  onChange,
  onDraft,
}: {
  item: TakeItem;
  value: string[];
  onChange: (values: string[]) => void;
  onDraft?: (values: string[]) => void;
}) {
  const [slot, setSlot] = useState(() =>
    Math.max(
      0,
      value.findIndex((x) => !x),
    ),
  );
  // What the child is typing is kept here, so the field answers at once while the save waits for a pause.
  const [typed, setTyped] = useState<string[]>(value);
  const late = useLateSave(onChange, onDraft);
  const header = (
    <>
      <p className="take-number">
        Câu {item.number}{" "}
        <span className="take-points">({points(item.points)} điểm)</span>
      </p>
      {item.audioUrl && (
        <p className="take-audio">
          <audio
            controls
            preload="metadata"
            src={item.audioUrl}
            aria-label="Nghe đoạn âm thanh của câu này"
          />
        </p>
      )}
    </>
  );
  if (item.type === "single_choice")
    return (
      <div className="take-question">
        {header}
        <p className="take-stem">{item.stem}</p>
        {item.stemImageUrl && (
          <img
            className="take-image"
            src={item.stemImageUrl}
            alt="Hình của câu hỏi"
          />
        )}
        <div
          className="take-options"
          role="radiogroup"
          aria-label={`Câu ${item.number}`}
        >
          {item.options.map((o) => (
            <button
              key={o.key}
              role="radio"
              aria-checked={value[0] === o.key}
              className={value[0] === o.key ? "chosen" : undefined}
              onClick={() => onChange([o.key])}
            >
              {o.imageUrl ? (
                <img src={o.imageUrl} alt={o.text || `Phương án ${o.key}`} />
              ) : (
                o.text
              )}
            </button>
          ))}
        </div>
      </div>
    );
  if (item.type === "multi_choice") {
    const chosen = new Set(value.filter(Boolean));
    const toggle = (key: string) =>
      onChange(
        item.options
          .map((o) => o.key)
          .filter((k) => (k === key ? !chosen.has(k) : chosen.has(k))),
      );
    return (
      <div className="take-question">
        {header}
        <p className="take-stem">{item.stem}</p>
        {item.stemImageUrl && (
          <img
            className="take-image"
            src={item.stemImageUrl}
            alt="Hình của câu hỏi"
          />
        )}
        {item.choose !== null && (
          <p className="take-hint" id={`choose-${item.order}`}>
            Chọn {item.choose} đáp án.
          </p>
        )}
        <div
          className="take-options"
          role="group"
          aria-label={`Câu ${item.number}`}
          aria-describedby={
            item.choose !== null ? `choose-${item.order}` : undefined
          }
        >
          {item.options.map((o) => (
            <button
              key={o.key}
              role="checkbox"
              aria-checked={chosen.has(o.key)}
              className={chosen.has(o.key) ? "chosen" : undefined}
              onClick={() => toggle(o.key)}
            >
              {o.imageUrl ? (
                <img src={o.imageUrl} alt={o.text || `Phương án ${o.key}`} />
              ) : (
                o.text
              )}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (item.type === "essay")
    return (
      <div className="take-question">
        {header}
        <p className="take-stem">{item.stem}</p>
        {item.stemImageUrl && (
          <img
            className="take-image"
            src={item.stemImageUrl}
            alt="Hình của câu hỏi"
          />
        )}
        <label className="take-essay">
          Bài làm của em
          <textarea
            rows={8}
            maxLength={2000}
            value={typed[0] ?? ""}
            onChange={(e) => {
              setTyped([e.target.value]);
              late.queue([e.target.value]);
            }}
            onBlur={late.flush}
          />
          <span className="take-hint">
            {(typed[0] ?? "").length}/2000 ký tự
          </span>
        </label>
      </div>
    );
  if (item.fillMode === "type") {
    const type = (n: number, text: string) => {
      const next = Array.from({ length: item.blanks }, (_, i) =>
        i === n - 1 ? text : (typed[i] ?? ""),
      );
      setTyped(next);
      late.queue(next);
    };
    return (
      <div className="take-question">
        {header}
        {item.stemImageUrl && (
          <img
            className="take-image"
            src={item.stemImageUrl}
            alt="Hình của câu hỏi"
          />
        )}
        <TypedStem
          item={item}
          value={typed}
          onType={type}
          onLeave={late.flush}
        />
        <p className="take-hint">Em gõ câu trả lời vào từng chỗ trống.</p>
      </div>
    );
  }
  const parts = stemParts(item.stem);
  const filled = Array.from({ length: item.blanks }, (_, i) => value[i] ?? "");
  function put(chip: string) {
    const next = [...filled];
    next[slot] = chip;
    onChange(next);
    const empty = next.findIndex((x, i) => !x && i !== slot);
    if (empty >= 0) setSlot(empty);
  }
  return (
    <div className="take-question">
      {header}
      {item.stemImageUrl && (
        <img
          className="take-image"
          src={item.stemImageUrl}
          alt="Hình của câu hỏi"
        />
      )}
      <p className="take-stem take-fill">
        {parts.map((part, i) => (
          <span key={i}>
            {part}
            {i < parts.length - 1 && (
              <button
                className={`take-blank${i === slot ? " selected" : ""}${filled[i] ? " filled" : ""}`}
                aria-label={
                  filled[i]
                    ? `Ô ${i + 1}: ${filled[i]}. Bấm để xoá`
                    : `Ô ${i + 1} trống`
                }
                onClick={() => {
                  if (filled[i] && i === slot) {
                    const next = [...filled];
                    next[i] = "";
                    onChange(next);
                  }
                  setSlot(i);
                }}
              >
                {filled[i] || "?"}
              </button>
            )}
          </span>
        ))}
      </p>
      <p className="take-hint">
        Bấm vào ô trống rồi chọn số hoặc dấu bên dưới.
      </p>
      <div className="take-chips">
        {item.options.map((o) => (
          <button key={o.key} onClick={() => put(o.text)}>
            {o.text}
          </button>
        ))}
      </div>
    </div>
  );
}

function ResultList({ result }: { result: NonNullable<Attempt["result"]> }) {
  const tenth =
    result.maxScore > 0
      ? Math.round((result.score / result.maxScore) * 1000) / 100
      : 0;
  return (
    <div className="take-result">
      <p className="take-score">
        Em được <strong>{points(result.score)}</strong> /{" "}
        {points(result.maxScore)} điểm (thang 10:{" "}
        <strong>{points(tenth)}</strong>).
        <span className="take-hint">
          {" "}
          Làm đúng hết {result.correct}/{result.total} câu.
        </span>
      </p>
      {result.pendingEssays > 0 && (
        <p className="take-hint" role="status">
          Chưa gồm phần tự luận: thầy cô sẽ chấm rồi cho em biết điểm cuối cùng.
        </p>
      )}
      <ol>
        {result.items.map((x) => {
          // An essay the teacher has not scored yet is "waiting"; once scored it reads like any other question.
          const essay = x.type === "essay" && !x.graded;
          const partial = !x.correct && x.score > 0;
          return (
            <li
              key={x.number}
              className={
                essay
                  ? "pending"
                  : x.correct
                    ? "right"
                    : partial
                      ? "partial"
                      : "wrong"
              }
            >
              <span aria-hidden="true" className="take-mark">
                {essay ? <PencilLine size={16} /> : x.correct ? <Check size={16} /> : partial ? <CircleDashed size={16} /> : <X size={16} />}
              </span>{" "}
              Câu {x.number}: {x.stem}
              <span className="take-key">
                {" "}
                ·{" "}
                {essay
                  ? "Chờ thầy cô chấm"
                  : `${points(x.score)}/${points(x.points)} điểm`}
              </span>
              {!x.correct && x.type !== "essay" && (
                <span className="take-key">
                  {" "}
                  · Đáp án: {x.answer.join(" ; ")}
                </span>
              )}
              {x.comment && (
                <span className="take-key take-remark">
                  {" "}
                  · Nhận xét của thầy cô: {x.comment}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

type TrialExam = { title: string; status: string; durationMinutes: number | null; total: number; items: TakeItem[] };
type TrialScore = { result: NonNullable<Attempt["result"]>; skills: { skillId: string; code: string | null; tasks: number; correct: number }[] };

/**
 * Xem thử (#86): the teacher takes the exam with the student's own question views, in the exam's order, before or after
 * opening it. Nothing is stored: the answers stay in the page, "Nộp thử" asks the server to score them and shows the keys.
 * With a duration the clock counts the time used and never submits.
 */
export function ExamTry({ path, onClose }: { path: string; onClose: () => void }) {
  const [exam, setExam] = useState<TrialExam | null>(null);
  const [error, setError] = useState("");
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState<TrialScore | null>(null);
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    api<TrialExam>(`${path}/try`).then(setExam, (e) => setError(message(e, "Không tải được đề để xem thử.")));
  }, [path]);
  useEffect(() => {
    if (!exam?.durationMinutes || score) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [exam?.durationMinutes, score]);
  const banner = (
    <p className="take-try-banner" role="note">
      <span>Đang xem thử — không lưu gì</span>
      <button type="button" onClick={onClose}>
        <X size={18} aria-hidden="true" /> Thoát xem thử
      </button>
    </p>
  );
  if (!exam)
    return (
      <section className="take take-try" aria-label="Xem thử như học sinh">
        {banner}
        {error ? <p className="error" role="alert">{error}</p> : <p role="status">Đang tải…</p>}
      </section>
    );
  const items = exam.items;
  const item = items[index];
  const answered = items.filter((x) => (answers[String(x.order)] ?? []).some((v) => v)).length;
  const used = Math.floor((now - started) / 1000);
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const waiting = Object.entries(answers).map(([order, values]) => ({ order: Number(order), values }));
      setScore(await api<TrialScore>(`${path}/try/score`, "POST", { answers: waiting }));
    } catch (e) {
      setError(message(e, "Không chấm thử được. Thử lại nhé."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="take take-try" aria-label="Xem thử như học sinh">
      {banner}
      <h2 className="take-try-title">{exam.title}</h2>
      {score ? (
        <div className="take-card take-done">
          <h3>Kết quả nộp thử</h3>
          <ul className="take-try-skills" aria-label="Đúng theo kỹ năng chính">
            {score.skills.map((s) => (
              <li key={s.skillId}>
                {s.code ?? "?"}: {s.correct}/{s.tasks}
              </li>
            ))}
          </ul>
          <ResultList result={score.result} />
          <div className="take-actions">
            <button
              type="button"
              className="primary"
              onClick={() => {
                setScore(null);
                setAnswers({});
                setIndex(0);
                setStarted(Date.now());
                setNow(Date.now());
              }}
            >
              Làm lại thử
            </button>
            <button type="button" onClick={onClose}>
              Thoát xem thử
            </button>
          </div>
        </div>
      ) : (
        <div className="take-card">
          <div className="take-status">
            <span>Giáo viên xem thử</span>
            <span>
              Đã làm {answered}/{items.length}
            </span>
            {exam.durationMinutes && (
              <span className="take-timer" role="timer" aria-live="off">
                ⏱ {Math.floor(used / 60)}:{String(used % 60).padStart(2, "0")} / {exam.durationMinutes} phút
              </span>
            )}
          </div>
          <nav className="take-dots" aria-label="Chọn câu">
            {items.map((x, i) => (
              <button
                key={x.order}
                type="button"
                aria-current={i === index ? "step" : undefined}
                className={(answers[String(x.order)] ?? []).some((v) => v) ? "done" : undefined}
                onClick={() => setIndex(i)}
              >
                {x.number}
              </button>
            ))}
          </nav>
          {item && (
            <QuestionView
              key={item.order}
              item={item}
              value={answers[String(item.order)] ?? []}
              onChange={(values) => setAnswers((a) => ({ ...a, [String(item.order)]: values }))}
            />
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="take-actions">
            <button type="button" disabled={index === 0} onClick={() => setIndex(index - 1)}>
              <ChevronLeft size={18} aria-hidden="true" /> Câu trước
            </button>
            {index < items.length - 1 ? (
              <button type="button" className="primary" onClick={() => setIndex(index + 1)}>
                Câu sau <ChevronRight size={18} aria-hidden="true" />
              </button>
            ) : (
              <button type="button" className="primary" disabled={busy} onClick={() => void submit()}>
                Nộp thử
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

type SeatAnswers = { studentId: string; studentName: string; attemptStatus: string; submittedAt: string | null; result: NonNullable<Attempt["result"]> };

/** One student's submitted work for the teacher (#89): the student's result view, in the order the student met the questions. */
export function SeatWork({ path }: { path: string }) {
  const [work, setWork] = useState<SeatAnswers | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setWork(null);
    api<SeatAnswers>(path).then(setWork, (e) => setError(message(e, "Không tải được bài làm.")));
  }, [path]);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!work) return <p role="status">Đang tải…</p>;
  return (
    <div className="take seat-work">
      <ResultList result={work.result} />
    </div>
  );
}
