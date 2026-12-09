import type { MonthlyPreview } from "./reporting-api";
import { vnDateTime } from "./format-date";

export function ReportPreview({ preview, path }: { preview: MonthlyPreview; path: string }) {
  return <div className="report-preview">
    <p>Tổng cần thu: {BigInt(preview.totalDueVnd).toLocaleString("vi-VN")} đồng</p>
    <p className="muted">Bản xem trước dùng được đến {vnDateTime(preview.expiresAt)}.</p>
    {/* On a phone a scrolling frame inside a scrolling sheet does not scroll by touch: the page opens in its own tab,
        where it scrolls and zooms normally (one A4 layout, shown zoomed out). */}
    <p><a className="button-link report-preview-open" href={`/api${path}/previews/${preview.id}/html`} target="_blank" rel="noopener noreferrer">Mở xem trước toàn màn hình</a></p>
    <iframe title="Xem trước báo cáo tháng" sandbox="" referrerPolicy="no-referrer" src={`/api${path}/previews/${preview.id}/html`} />
  </div>;
}
