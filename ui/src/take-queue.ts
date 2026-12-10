import { ApiError, api } from "./api";

/**
 * The answers a student has given but the server has not stored yet (#85).
 *
 * - Every answer is written to the browser's storage before it is sent, under the exam link, the student and the attempt
 *   number, so it survives a lost network, a reload or a closed tab. Another attempt (after "Cho làm lại") starts empty.
 * - One request at a time (each save changes the seat's version, so parallel saves would collide), latest value per
 *   question. A network error, 5xx, 409 or 429 is sent again after 1, 2, 4… seconds (at most 30), or after the time a 429
 *   asks for. Any other refusal (submitted, time over, session ended) stops sending and is reported as `closed`.
 * - Storage that cannot be used (private mode, blocked) is skipped: the page still works, only without keeping answers
 *   across a reload.
 */
export type SaveState = "idle" | "saving" | "saved" | "retrying";
type Stored = { student: string; attemptNo: number; pending: Record<string, string[]> };

const key = (token: string) => `ekt.take.${token}`;
const same = (a: string[] | undefined, b: string[] | undefined) =>
  !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);

function read(token: string): Stored | null {
  try {
    const raw = window.localStorage.getItem(key(token));
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}
function write(token: string, value: Stored | null) {
  try {
    if (value) window.localStorage.setItem(key(token), JSON.stringify(value));
    else window.localStorage.removeItem(key(token));
  } catch {
    /* storage not available: keep going without it */
  }
}

/** The attempt itself is over or no longer ours (submitted, time up, exam closed, session ended): stop and reload. */
export const attemptOver = (e: unknown) => e instanceof ApiError && (e.status === 401 || !!e.errors?.attempt);

/** Whether a failed request is worth sending again, and after how long the server asked for (429). */
export function retryable(e: unknown): { again: boolean; after?: number } {
  if (!(e instanceof ApiError)) return { again: true }; // network error: fetch rejected
  if (e.status === 429) {
    const seconds = Number(e.data.retryAfterSeconds);
    return { again: true, after: Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined };
  }
  return { again: e.status === 0 || e.status === 409 || e.status >= 500 };
}

export class TakeQueue {
  private stored: Stored | null = null;
  // The copy in memory is the truth while the page is open; storage is its backup.
  private pending: Record<string, string[]> = {};
  private sending = false;
  private paused = false;
  private delay = 0;
  private timer: number | null = null;
  private listeners = new Set<() => void>();
  state: SaveState = "idle";
  /** Set when the server refused a save for good (attempt over); the page reloads the attempt. */
  closed = false;
  onClosed: () => void = () => {};

  constructor(
    private base: string,
    private token: string,
  ) {}

  /** Listens for the network coming back while the page is shown; returns the cleanup. */
  start() {
    window.addEventListener("online", this.wake);
    return () => {
      window.removeEventListener("online", this.wake);
      if (this.timer !== null) window.clearTimeout(this.timer);
      this.timer = null;
    };
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }
  private set(state: SaveState) {
    this.state = state;
    this.listeners.forEach((l) => l());
  }

  /**
   * Starts on an attempt: answers kept on this device for another student or attempt are dropped, the ones for this attempt
   * are laid over the server's and sent. Returns the answers to show.
   */
  bind(student: string, attemptNo: number, server: Record<string, string[]>): Record<string, string[]> {
    const kept = read(this.token);
    const mine = kept && kept.student === student && kept.attemptNo === attemptNo ? kept.pending : {};
    this.stored = { student, attemptNo, pending: mine };
    this.pending = { ...mine };
    this.closed = false;
    this.paused = false;
    if (Object.keys(mine).length > 0) write(this.token, this.stored);
    else write(this.token, null);
    this.kick();
    return { ...server, ...mine };
  }

  /** Keeps a value on the device at once, without sending it (typing; the send follows after a pause). */
  keep(order: number, values: string[]) {
    if (!this.stored) return;
    this.pending[String(order)] = values;
    this.stored.pending = this.pending;
    write(this.token, this.stored);
  }

  put(order: number, values: string[]) {
    this.keep(order, values);
    this.kick();
  }

  /** What still waits, in question order, to go with the submit. */
  waiting(): { order: number; values: string[] }[] {
    return Object.entries(this.pending)
      .map(([order, values]) => ({ order: Number(order), values }))
      .sort((a, b) => a.order - b.order);
  }

  has() {
    return Object.keys(this.pending).length > 0;
  }

  /** The submit takes the waiting answers with it: no save is sent meanwhile. */
  pause() {
    this.paused = true;
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
  }
  resume() {
    this.paused = false;
    this.kick();
  }

  /** Drops what waits (the server refused it as malformed): it would be refused again, and with the submit too. */
  drop(order?: number) {
    if (order === undefined) this.pending = {};
    else delete this.pending[String(order)];
    if (this.stored) {
      this.stored.pending = this.pending;
      write(this.token, this.has() ? this.stored : null);
    }
  }

  /** The attempt is over and stored: nothing is kept for it any more. */
  clear() {
    this.pending = {};
    this.stored = null;
    write(this.token, null);
    this.pause();
    this.set("idle");
  }

  private wake = () => {
    this.delay = 0;
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    this.kick();
  };

  private kick() {
    if (this.sending || this.paused || this.closed || this.timer !== null) return;
    const next = Object.entries(this.pending)[0];
    if (!next) return;
    void this.send(Number(next[0]), next[1]);
  }

  private async send(order: number, values: string[]) {
    this.sending = true;
    if (this.state !== "retrying") this.set("saving");
    try {
      const saved = await api<{ attemptStatus: string }>(`${this.base}/attempt/answers/${order}`, "PUT", { values });
      // Only what was sent is done: a change made while it travelled stays waiting.
      if (same(this.pending[String(order)], values)) this.drop(order);
      this.delay = 0;
      this.sending = false;
      if (saved.attemptStatus !== "in_progress") return this.close();
      this.set(this.has() ? "saving" : "saved");
      this.kick();
    } catch (e) {
      this.sending = false;
      if (attemptOver(e)) return this.close();
      const { again, after } = retryable(e);
      if (!again) {
        // Only this answer was refused (malformed, unknown question): drop it and go on, never reload for it.
        if (same(this.pending[String(order)], values)) this.drop(order);
        this.set(this.has() ? "saving" : "idle");
        return this.kick();
      }
      this.delay = Math.min(30_000, this.delay ? this.delay * 2 : 1000);
      this.set("retrying");
      if (this.paused) return;
      this.timer = window.setTimeout(() => {
        this.timer = null;
        this.kick();
      }, after ?? this.delay);
    }
  }

  private close() {
    this.closed = true;
    this.set("idle");
    // While a submit is on its way, a save refused because the attempt just ended is expected: the submit answers it.
    if (!this.paused) this.onClosed();
  }
}
