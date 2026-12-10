// The fit counters of the report editor (SlotEditor). The old report form was replaced by editing on the page (round 4, Q21).
// Page 1 of the PDF is what the teacher screenshots for the parent. These are the lengths that still fit beside the
// tiles, results and payment box; going over is allowed (the rest flows to page 2), the note only says so.
const COMMENT_FITS = 500;
const ROADMAP_FITS = 5;
export function commentFit(text: string) {
  const used = text.trim().length;
  return { text: `${used}/${COMMENT_FITS} ký tự`, over: used > COMMENT_FITS };
}
export function roadmapFit(text: string) {
  const lines = text.split("\n").filter((l) => l.trim()).length;
  return { text: `${lines}/${ROADMAP_FITS} dòng`, over: lines > ROADMAP_FITS || text.trim().length > COMMENT_FITS };
}
export function FitNote({ id, text, over }: { id: string; text: string; over: boolean }) {
  return (
    <p id={id} className={over ? "fit-note over" : "fit-note"}>
      {text} · {over ? "dài hơn trang 1, phần dư sẽ sang trang 2 và không có trong ảnh gửi phụ huynh" : "vừa trang 1"}
    </p>
  );
}
