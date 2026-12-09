import { api } from "./api";
import {
  reportPath,
  type MonthlyExport,
  type MonthlyPreview,
} from "./reporting-api";

// A saved export can be sent as-is only while it is ready and its source data has not changed.
export const isSendable = (item: MonthlyExport) =>
  item.state === "ready" && item.freshness?.state === "current";

async function currentExport(path: string, create: boolean) {
  const items = await api<MonthlyExport[]>(`${path}/exports`);
  const found = items.find(isSendable);
  if (found || !create) return found;
  // No up-to-date PDF: capture the source as it is now and store a new export. The saved draft is
  // used unchanged; nothing is sent to parents until the teacher confirms in the share sheet.
  const preview = await api<MonthlyPreview>(`${path}/previews`, "POST", {});
  return api<MonthlyExport>(`${path}/exports`, "POST", {
    previewId: preview.id,
    draftVersion: preview.draftVersion,
    idempotencyKey: crypto.randomUUID(),
  });
}

// The monthly report of one student (ADR 0005): the "Hóa đơn" screen has no separate receipt. The teacher
// downloads it, or downloads it and opens Zalo to attach it; the system never sends anything itself.
// `image` asks for the PNG of page 1 (what parents read on Zalo); an export made before images existed gives its PDF.
export async function monthlyReportFile(
  classId: string,
  studentId: string,
  month: string,
  studentName: string,
  image = false,
): Promise<File> {
  const path = reportPath(classId, studentId, month);
  const item = await currentExport(path, true);
  if (!item || item.state !== "ready")
    throw new Error("PDF chưa sẵn sàng. Vui lòng thử lại sau ít phút.");
  const link = await api<{ url: string; imageUrl: string | null }>(
    `${path}/exports/${item.id}/download-link`,
    "POST",
    {},
  );
  const png = image && !!link.imageUrl;
  const response = await fetch(png ? link.imageUrl! : link.url, { credentials: "same-origin" });
  if (!response.ok) throw new Error(png ? "Không thể tải ảnh báo cáo." : "Không thể tải file PDF.");
  return new File(
    [await response.blob()],
    `bao-cao-${month}-${studentName.replace(/\s+/g, "-")}.${png ? "png" : "pdf"}`,
    { type: png ? "image/png" : "application/pdf" },
  );
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = file.name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// Zalo cannot be given a file through a link: open the parent's chat when their phone number is known (the
// contact phone of the profile), otherwise Zalo Web, and the teacher attaches the downloaded PDF.
export function zaloUrl(phone: string | null | undefined) {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 9
    ? `https://zalo.me/${digits}`
    : "https://chat.zalo.me/";
}
