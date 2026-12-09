import { money } from "./tuition-api";
import { formatMonth } from "./format-date";

// Pure parts of the Zalo debt reminder (see ZaloReminder.tsx): the text, the phone number zalo.me expects, and the
// "Đã nhắc" line.

export type ReminderSummary = {
  studentId: string;
  count: number;
  lastAt: string;
  lastAmountVnd: string;
};

export type ReminderTransfer = {
  amountVnd: string;
  content: string;
  bankName: string;
  accountNo: string;
  accountName: string;
  /** The image to send: a VietQR with the amount, or the bank's static QR (no amount), or none. */
  qrDataUrl: string | null;
  qrHasAmount: boolean;
};

export const remindersPath = (classId: string, month: string) =>
  `/billing/classes/${classId}/reminders?month=${encodeURIComponent(month)}`;

/** "Đã nhắc 2 lần, gần nhất 08/12/2026": shown on the student's card. */
export function reminderText(summary: ReminderSummary | undefined) {
  if (!summary) return "";
  const at = new Date(summary.lastAt).toLocaleDateString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  return summary.count > 1
    ? `Đã nhắc phụ huynh ${summary.count} lần, gần nhất ${at}`
    : `Đã nhắc phụ huynh ngày ${at}`;
}

/** A Vietnamese phone number as zalo.me expects it: digits only, 0 instead of +84. */
export function zaloPhone(phone: string | null | undefined) {
  const digits = (phone ?? "").replace(/\D/g, "");
  const local = digits.startsWith("84") && digits.length === 11 ? `0${digits.slice(2)}` : digits;
  return /^0\d{9}$/.test(local) ? local : null;
}

export function reminderMessage(input: {
  parentName: string | null;
  studentName: string;
  className: string;
  month: string;
  transfer: ReminderTransfer;
}) {
  const { transfer } = input;
  const greeting = input.parentName?.trim() ? `Chào ${input.parentName.trim()},` : "Chào phụ huynh,";
  const qr = transfer.qrDataUrl
    ? transfer.qrHasAmount
      ? " hoặc quét mã QR gửi kèm (đã có sẵn số tiền và nội dung)"
      : " hoặc quét mã QR gửi kèm (mã không kèm số tiền, phụ huynh nhập đúng số tiền và nội dung giúp)"
    : "";
  return [
    `${greeting} học phí lớp ${input.className} của ${input.studentName} tính đến tháng ${formatMonth(input.month)} còn ${money(transfer.amountVnd)}.`,
    `Phụ huynh vui lòng chuyển khoản vào ${transfer.bankName}, số tài khoản ${transfer.accountNo} (${transfer.accountName}), nội dung "${transfer.content}"${qr}.`,
    "Cảm ơn phụ huynh.",
  ].join("\n");
}
