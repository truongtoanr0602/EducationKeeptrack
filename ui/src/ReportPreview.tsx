import type { MonthlyPreview } from "./reporting-api";
import { vnDateTime } from "./format-date";

export function ReportPreview({ preview, path }: { preview: MonthlyPreview; path: string }) {
  return <div className="report-preview">
    <p>Tổng cần thu: {BigInt(preview.totalDueVnd).toLocaleString("vi-VN")} đồng</p>
    <p className="muted">Bản xem trước dùng được đến {vnDateTime(preview.expiresAt)}.</p>
    <p><a href={`/api${path}/previews/${preview.id}/html`} target="_blank" rel="noopener noreferrer">Mở xem trước toàn màn hình</a></p>
    <iframe title="Xem trước báo cáo tháng" sandbox="" referrerPolicy="no-referrer" src={`/api${path}/previews/${preview.id}/html`} />
  </div>;
}
