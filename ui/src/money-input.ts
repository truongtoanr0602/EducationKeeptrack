// Money as the teacher types it (design-system MASTER §8, MoneyInput). The form state stays a string of digits
// ("1500000"), exactly what the API payloads and the forms' own checks expect; only the field shows the grouped
// form ("1.500.000") and the amount in words.

/** Keeps the digits of what was typed, without leading zeros, at most `max` of them. */
export function digitsOf(text: string, max = 15): string {
  return text.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, max);
}

/** "1500000" → "1.500.000" (Vietnamese grouping, no decimals). */
export function groupDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Where the caret goes in the grouped text so that `digitsBefore` digits stay on its left. */
export function caretAfterDigits(grouped: string, digitsBefore: number): number {
  if (digitsBefore <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < grouped.length; i++) {
    if (/\d/.test(grouped[i]) && ++seen === digitsBefore) return i + 1;
  }
  return grouped.length;
}

const ones = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
// Group names by position from the right: units, nghìn, triệu, tỷ, then nghìn tỷ, triệu tỷ.
const scales = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ"];

// One group of three digits. `full` is set for every group after the first non-zero one, so the hundreds are read
// even when they are zero ("một triệu không trăm linh năm").
function readGroup(group: number, full: boolean): string {
  const hundred = Math.floor(group / 100);
  const ten = Math.floor((group % 100) / 10);
  const unit = group % 10;
  const words: string[] = [];
  if (full || hundred > 0) words.push(ones[hundred], "trăm");
  if (ten === 0) {
    if (unit > 0 && words.length > 0) words.push("linh");
  } else if (ten === 1) words.push("mười");
  else words.push(ones[ten], "mươi");
  if (unit > 0) {
    if (unit === 1 && ten >= 2) words.push("mốt");
    else if (unit === 5 && ten >= 1) words.push("lăm");
    else if (unit === 4 && ten >= 2) words.push("tư");
    else words.push(ones[unit]);
  }
  return words.join(" ");
}

/** "1500000" → "Một triệu năm trăm nghìn đồng"; empty for no digits. Reads up to 18 digits. */
export function amountInWords(digits: string): string {
  const clean = digits.replace(/\D/g, "").replace(/^0+/, "");
  if (!clean) return digits.replace(/\D/g, "") ? "Không đồng" : "";
  const groups: number[] = [];
  for (let end = clean.length; end > 0; end -= 3)
    groups.unshift(Number(clean.slice(Math.max(0, end - 3), end)));
  const parts: string[] = [];
  let started = false;
  groups.forEach((group, index) => {
    const scale = scales[groups.length - 1 - index];
    if (group === 0) return;
    parts.push(readGroup(group, started));
    if (scale) parts.push(scale);
    started = true;
  });
  const text = parts.join(" ");
  return `${text[0].toUpperCase()}${text.slice(1)} đồng`;
}
