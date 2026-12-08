import { api, ApiError } from "./api";

export type Receipt = {
  id: string;
  studentId: string;
  amountVnd: string;
  receivedOn: string;
  note: string | null;
  recordedAt: string;
  unallocatedVnd: string;
  allocations: { month: string; amountVnd: string }[];
  status: "active" | "cancelled" | "replaced";
  method?: PaymentMethod | null;
  correction: {
    reason: string;
    recordedAt: string;
    recordedBy: string;
    replacementId: string | null;
    changes: { version: number; before: ReceiptState[]; after: ReceiptState[] };
  } | null;
};
export type ReceiptState = Pick<
  Receipt,
  | "id"
  | "amountVnd"
  | "receivedOn"
  | "note"
  | "status"
  | "unallocatedVnd"
  | "allocations"
  | "method"
>;
export type StudentPayments = {
  studentId: string;
  name: string;
  oldDebtVnd: string;
  currentDebtVnd: string;
  totalDebtVnd: string;
  unallocatedVnd: string;
  allocationExcessVnd: string;
  periods: {
    month: string;
    feesVnd: string;
    paidVnd: string;
    debtVnd: string;
    status: "unpaid" | "partial" | "paid";
    allocationExcessVnd: string;
  }[];
  receipts: Receipt[];
};
export type PaymentsReport = {
  month: string;
  version: number;
  status: "ready" | "pending" | "missing-rate" | "needs-review";
  totalDebtVnd: string;
  students: StudentPayments[];
};
export type ReceiptDraft = {
  studentId: string;
  amountVnd: string;
  receivedOn: string;
  note: string;
  idempotencyKey: string;
  version: number;
  method: PaymentMethod;
};
export const paymentStatus = {
  unpaid: "Chưa trả",
  partial: "Trả một phần",
  paid: "Đã trả đủ",
};

export type PaymentMethod = "cash" | "transfer";
export const paymentMethods: { value: PaymentMethod; label: string }[] = [
  { value: "cash", label: "Tiền mặt" },
  { value: "transfer", label: "Chuyển khoản" },
];
/** Receipts recorded before the method was asked have none: say so rather than guess. */
export const methodLabel = (method?: PaymentMethod | null) =>
  paymentMethods.find((m) => m.value === method)?.label ?? "Không ghi";

export const loadPayments = (classId: string, month: string) =>
  api<PaymentsReport>(
    `/billing/classes/${classId}/payments?month=${encodeURIComponent(month)}`,
  );

export const undoReason = "Hoàn tác ngay sau khi ghi nhận";

/**
 * Hoàn tác on the toast after a receipt is recorded: cancels it with a fixed reason, so the cancelled receipt stays
 * in the history (struck through) as the audit trail. One idempotency key per toast: a lost answer is retried once
 * with the same key and cannot cancel twice.
 */
export async function undoReceipt(classId: string, receiptId: string, month: string) {
  const { version } = await loadPayments(classId, month);
  const body = {
    action: "cancel",
    reason: undoReason,
    idempotencyKey: crypto.randomUUID(),
    version,
  };
  const path = `/billing/classes/${classId}/payments/${receiptId}/corrections`;
  try {
    await api(path, "POST", body);
  } catch (e) {
    if (e instanceof ApiError && e.status < 500) throw e;
    await api(path, "POST", body);
  }
}
