import { vnDateTime } from "./format-date";
import type { MonthlyExport } from "./reporting-api";

const freshnessText = {
  current: "Còn mới: khớp dữ liệu hiện tại",
  outdated: "Đã lỗi thời: dữ liệu đã thay đổi sau khi xuất",
  checking: "Đang cập nhật số liệu, chưa thể kết luận bản này còn mới",
  unknown: "",
} as const;

export function ReportExports({ items, busy, canUpdate, onDownload, onDownloadImage, onRecheck, onUpdate }: {
  items: MonthlyExport[]; busy: boolean; canUpdate: boolean;
  onDownload: (id: string) => void; onDownloadImage: (id: string) => void; onRecheck: () => void; onUpdate: () => void;
}) {
  const outdated = items.filter(x => x.freshness?.state === "outdated");
  return <div className="report-exports"><h3>Các bản xuất đã lưu</h3>
    {!items.length && <p>Chưa có bản xuất trong tháng này.</p>}
    {outdated.length > 0 && <p className="notice" role="status" data-testid="outdated-banner">
      Có {outdated.length} bản PDF đã lỗi thời. File đã xuất không bị sửa; muốn có bản mới hãy xem trước và xuất lại. Hệ thống không tự gửi cho phụ huynh.
      {" "}<button disabled={busy || !canUpdate} onClick={onUpdate}>Cập nhật báo cáo</button>
    </p>}
    {items.length > 0 && <button disabled={busy} onClick={onRecheck}>Kiểm tra lại bản xuất</button>}
    {items.map(item => {
      const state = item.freshness?.state ?? "unknown";
      return <article key={item.id} data-freshness={state}>
        <p>{vnDateTime(item.createdAt)} · Bản nháp {item.draftVersion} · {item.state === "ready" ? "Sẵn sàng" : item.state === "pending" ? "Đang xử lý" : "Chưa hoàn tất"}</p>
        {item.state === "ready" && state !== "unknown" && <p className={state === "outdated" ? "notice" : undefined} data-testid="freshness">{freshnessText[state]}</p>}
        {item.freshness?.changes.length ? <details><summary>Xem thay đổi ({item.freshness.changes.length})</summary>
          <ul>{item.freshness.changes.map((c, i) => <li key={i}><strong>{c.label}</strong>: {c.before} → {c.after}</li>)}</ul>
        </details> : null}
        {item.warnings.map(w => <p className="notice" key={w}>{w}</p>)}
        {item.state === "ready" && <div className="roster-actions">
          {/* The image is page 1 of the same export: what the teacher sends on Zalo. Exports made before it existed have the PDF only. */}
          {item.hasImage && <button className="primary" disabled={busy} onClick={() => onDownloadImage(item.id)}>Tải ảnh</button>}
          <button disabled={busy} onClick={() => onDownload(item.id)}>Tải PDF</button>
        </div>}
      </article>;
    })}
  </div>;
}
