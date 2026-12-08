import type { PaymentMethod } from "./payments-api";
import { api, ApiError } from "./api";
import type { DebtItem } from "./billing-api";
import type { PaymentsReport, Receipt } from "./payments-api";

// Recording "paid in full" for several students at once, on top of the one-receipt API.
//
// The server checks each receipt against the version of the class's whole tuition ledger, and every receipt moves
// that version on. So receipts go one at a time: record, read the class again for its new version, record the
// next. Each student keeps one idempotency key for the whole batch, including retries: after a lost response the
// server returns the receipt it already has for that key instead of writing a second one.
//
// A student is skipped, not paid, when the class is not ready to take money or when the debt the teacher saw has
// changed since: the teacher should look at that one again. A transport or server failure stops the batch at that
// student (the receipt may have been written); "Thử lại" replays it with the same key and carries on.

export type BulkStatus =
  | { kind: "waiting" }
  | { kind: "working" }
  | { kind: "done" }
  | { kind: "skipped"; reason: string }
  | { kind: "uncertain"; reason: string };

export type BulkItem = Pick<
  DebtItem,
  "classId" | "className" | "studentId" | "name" | "totalDebtVnd"
>;

export const bulkKey = (item: Pick<BulkItem, "classId" | "studentId">) =>
  `${item.classId}/${item.studentId}`;

export type BulkRun = {
  month: string;
  receivedOn: string;
  note: string;
  /** Same for the whole batch; part of each saved request, so a retry resends it. */
  method: PaymentMethod;
  /** Idempotency keys by student; kept by the caller so a retry reuses them. */
  keys: Map<string, string>;
  onStatus: (key: string, status: BulkStatus) => void;
};

const message = (e: unknown) =>
  e instanceof ApiError
    ? Object.values(e.errors ?? {})
        .flat()
        .join(" ") || e.message
    : "Không nhận được phản hồi.";

/** Records the items in order; returns false when it stopped on an uncertain result. */
export async function recordBulk(
  items: BulkItem[],
  run: BulkRun,
): Promise<boolean> {
  const byClass = new Map<string, BulkItem[]>();
  for (const item of items)
    byClass.set(item.classId, [...(byClass.get(item.classId) ?? []), item]);
  for (const [classId, students] of byClass) {
    const reportPath = `/billing/classes/${classId}/payments?month=${run.month}`;
    for (const item of students) {
      const key = bulkKey(item);
      run.onStatus(key, { kind: "working" });
      let report: PaymentsReport;
      try {
        report = await api<PaymentsReport>(reportPath);
      } catch (e) {
        run.onStatus(key, { kind: "uncertain", reason: message(e) });
        return false;
      }
      const retry = run.keys.has(key);
      const current = report.students.find(
        (s) => s.studentId === item.studentId,
      );
      // A replay must go through even though the debt already dropped: the server answers it with the first receipt.
      if (!retry) {
        if (report.status !== "ready") {
          run.onStatus(key, {
            kind: "skipped",
            reason:
              "Lớp chưa sẵn sàng nhận tiền (phí đang cập nhật hoặc cần đối chiếu).",
          });
          continue;
        }
        if (!current || current.totalDebtVnd !== item.totalDebtVnd) {
          run.onStatus(key, {
            kind: "skipped",
            reason: "Số nợ đã thay đổi từ lúc chọn; mở lại để kiểm tra.",
          });
          continue;
        }
      }
      if (!retry) run.keys.set(key, crypto.randomUUID());
      try {
        await api<Receipt>(`/billing/classes/${classId}/payments`, "POST", {
          studentId: item.studentId,
          amountVnd: item.totalDebtVnd,
          receivedOn: run.receivedOn,
          note: run.note,
          method: run.method,
          idempotencyKey: run.keys.get(key),
          version: report.version,
        });
        run.keys.delete(key);
        run.onStatus(key, { kind: "done" });
      } catch (e) {
        if (e instanceof ApiError && e.status < 500) {
          // Refused before anything was written (a 409 means the ledger moved): nothing to replay.
          run.keys.delete(key);
          run.onStatus(key, { kind: "skipped", reason: message(e) });
          // Signed out or no longer allowed to write: every next student would be refused the same way.
          if (e.status === 401 || e.status === 403) return false;
          continue;
        }
        run.onStatus(key, {
          kind: "uncertain",
          reason: "Kết quả chưa rõ; thử lại để đối chiếu, sẽ không ghi trùng.",
        });
        return false;
      }
    }
  }
  return true;
}
