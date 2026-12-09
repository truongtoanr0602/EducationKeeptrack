import { useEffect, useRef, useState } from "react";

/**
 * Drafts of popup forms (design-system MASTER §8): what was typed survives a reload, a closed tab or a sign-in that
 * expired, and comes back the next time the same form opens.
 *
 * - Stored in this browser only, per signed-in teacher: `ekt.draft.<email>.<form>`.
 * - Dropped after a successful save, on "Bỏ nháp", after 7 days, and for every form when the teacher signs out
 *   (student names and phone numbers should not stay on a shared device).
 * - An edit form stores the version it started from; if the record has changed since, the draft is not applied.
 * - Never used for money forms: a restored amount could be saved by mistake, which the review step is there to stop.
 */
const PREFIX = "ekt.draft.";
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
let owner: string | null = null;

type Stored<T> = { value: T; base: number | null; at: number };

const store = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
const keyOf = (form: string) =>
  owner ? `${PREFIX}${owner.toLowerCase()}.${form}` : null;

/** The shell calls this when a teacher signs in (and with null when nobody is signed in). */
export function setDraftOwner(email: string | null) {
  owner = email;
}

/** Removes every draft of one teacher: on an explicit sign-out. */
export function clearDrafts(email: string) {
  const s = store();
  if (!s) return;
  const prefix = `${PREFIX}${email.toLowerCase()}.`;
  for (let i = s.length - 1; i >= 0; i--) {
    const k = s.key(i);
    if (k?.startsWith(prefix)) s.removeItem(k);
  }
}

function read<T>(form: string): Stored<T> | null {
  const key = keyOf(form);
  const s = store();
  if (!key || !s) return null;
  try {
    const raw = s.getItem(key);
    if (!raw) return null;
    const stored = JSON.parse(raw) as Stored<T>;
    if (Date.now() - stored.at > MAX_AGE) {
      s.removeItem(key);
      return null;
    }
    return stored;
  } catch {
    return null;
  }
}
function remove(form: string) {
  const key = keyOf(form);
  if (key) store()?.removeItem(key);
}

/**
 * Keeps `value` as the draft of `form` and restores it once when the form opens. `initial` is what the form starts
 * with: a value equal to it is not a draft. `base` is the version of the record being edited (none for a new one).
 */
export function useDraft<T>(
  form: string,
  value: T,
  setValue: (value: T) => void,
  initial: T,
  base?: number,
) {
  const [restored, setRestored] = useState(false);
  const ready = useRef(false);
  const done = useRef(false);
  const start = useRef(JSON.stringify(initial));
  useEffect(() => {
    const stored = read<T>(form);
    if (stored) {
      if ((stored.base ?? null) !== (base ?? null)) remove(form);
      else if (JSON.stringify(stored.value) !== start.current) {
        setValue(stored.value);
        setRestored(true);
      }
    }
    ready.current = true;
    // Restoring happens once, when the form opens.
  }, [form]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ready.current || done.current) return;
    const key = keyOf(form);
    const s = store();
    if (!key || !s) return;
    if (JSON.stringify(value) === start.current) s.removeItem(key);
    else
      try {
        s.setItem(
          key,
          JSON.stringify({ value, base: base ?? null, at: Date.now() } satisfies Stored<T>),
        );
      } catch {
        // Storage full or blocked: the form still works, only without a draft.
      }
  }, [form, value, base]);
  return {
    restored,
    /** After a successful save: forget the draft and stop keeping one. */
    clear() {
      done.current = true;
      remove(form);
      setRestored(false);
    },
    /** "Bỏ nháp": back to what the form started with. */
    discard() {
      remove(form);
      setValue(JSON.parse(start.current) as T);
      setRestored(false);
    },
  };
}

/** "Đã khôi phục bản nháp" with a way to drop it, shown at the top of a form whose draft came back. */
export function DraftNotice({ onDiscard }: { onDiscard: () => void }) {
  return (
    <p className="notice draft-notice" role="status">
      Đã khôi phục bản nháp chưa lưu.{" "}
      <button type="button" onClick={onDiscard}>
        Bỏ nháp
      </button>
    </p>
  );
}
