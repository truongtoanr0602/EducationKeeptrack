// The API and the date inputs speak ISO (2026-11-10, 2026-11); a Vietnamese reader expects 10/11/2026 and 11/2026.
// Only plain calendar dates and months are rewritten: anything else comes back as it was, so a missing value or a
// date-time string is never mangled.

const date = /^(\d{4})-(\d{2})-(\d{2})$/;
const month = /^(\d{4})-(\d{2})$/;

export function formatDate(value: string | null | undefined): string {
  if (!value) return "";
  const match = date.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

export function formatMonth(value: string | null | undefined): string {
  if (!value) return "";
  const match = month.exec(value);
  return match ? `${match[2]}/${match[1]}` : value;
}

/** A moment as a teacher reads it, in Vietnam time and without seconds: "09/12/2026 14:05". */
export function vnDateTime(value: string | null | undefined): string {
  if (!value) return "";
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return value;
  const part = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Ho_Chi_Minh",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return `${part.day}/${part.month}/${part.year} ${part.hour}:${part.minute}`;
}

/** Moves a "yyyy-MM" month by whole months: shiftMonth("2026-12", 1) is "2027-01". */
export function shiftMonth(value: string, by: number): string {
  const match = month.exec(value);
  if (!match) return value;
  const total = Number(match[1]) * 12 + Number(match[2]) - 1 + by;
  return `${String(Math.floor(total / 12)).padStart(4, "0")}-${String((total % 12) + 1).padStart(2, "0")}`;
}

const weekdays = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

/** "Thứ Tư 09/12" for a "yyyy-MM-dd" date; the year is added when it is not `thisYear`: "Thứ Tư 09/12/2027". */
export function formatDay(value: string, thisYear?: string): string {
  const match = date.exec(value);
  if (!match) return value;
  const day = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay();
  const shown = match[1] === thisYear ? `${match[3]}/${match[2]}` : formatDate(value);
  return `${weekdays[day]} ${shown}`;
}
