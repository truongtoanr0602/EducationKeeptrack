/**
 * Folds Vietnamese text for searching: lower case, no tone or vowel marks, đ as d. A teacher typing "nguyen" finds
 * "Nguyễn". NFD splits the marks off every letter except đ/Đ, which is mapped by hand.
 */
export const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .trim();

/** True when every word of the query appears in one of the fields. */
export function matches(query: string, ...fields: (string | null | undefined)[]) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  const text = fields.map((f) => fold(f ?? "")).join(" ");
  return words.every((w) => text.includes(w));
}
