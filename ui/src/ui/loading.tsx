// What a screen shows before its first data arrives: the text for screen readers and a few placeholder bars,
// so the page keeps roughly its shape instead of jumping from one line of text to a full list.
// Only for a first load; a reload of data already on screen keeps the data and a short status line.
export function Loading({
  label = "Đang tải…",
  lines = 3,
}: {
  label?: string;
  lines?: number;
}) {
  return (
    <div className="loading-block" role="status" aria-busy="true">
      <span className="loading-label">{label}</span>
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="skeleton-bar" aria-hidden="true" />
      ))}
    </div>
  );
}
