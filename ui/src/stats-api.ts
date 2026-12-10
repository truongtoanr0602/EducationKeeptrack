import { api } from "./api";

/** collectedVnd: paid towards that month's own fees, whenever the money came. */
export type StatsMoney = { month: string; feesVnd: string; receivedVnd: string; collectedVnd: string };
/** What the money received in the month paid: earlier months, this month, later months or not yet owed (excess, prepaid). */
export type StatsReceivedSplit = { earlierVnd: string; thisMonthVnd: string; laterVnd: string };
export type StatsClass = {
  classId: string;
  name: string;
  subject: string;
  students: number;
  feesVnd: string;
  receivedVnd: string;
  debtVnd: string;
  sessionsHeld: number;
  sessionsCancelled: number;
  minutes: number;
  feePerHourVnd: string | null;
};
export type StatsAbsence = { classId: string; className: string; studentId: string; name: string; absent: number; held: number };
export type StatsMove = { classId: string; className: string; studentId: string; name: string; date: string };
export type StatsView = {
  month: string;
  thisMonth: StatsMoney;
  previousMonth: StatsMoney;
  debtVnd: string;
  months: StatsMoney[];
  sessionsHeld: number;
  minutes: number;
  feePerHourVnd: string | null;
  classes: StatsClass[];
  absences: StatsAbsence[];
  joined: StatsMove[];
  left: StatsMove[];
  receivedSplit: StatsReceivedSplit;
};

/** Short money for notes: "51,8 tr" from 1.000.000 đ, the full amount below that. */
export function shortMoney(vnd: string, full: (v: string) => string): string {
  const n = Number(vnd);
  if (Math.abs(n) < 1_000_000) return full(vnd);
  return `${(Math.round(n / 100_000) / 10).toLocaleString("vi-VN")} tr`;
}

/** Share of the month's fees collected so far, rounded down so 99,6% never reads as 100%. */
export const collectedShare = (m: StatsMoney): number | null =>
  Number(m.feesVnd) > 0 ? Math.floor((Number(m.collectedVnd) / Number(m.feesVnd)) * 100) : null;

export const loadStats = (month: string, classId: string) =>
  api<StatsView>(`/billing/stats?month=${month}${classId ? `&classId=${classId}` : ""}`);

/** "+12% so với tháng 11" style change; null when last month had nothing to compare with. */
export function change(now: string, before: string): number | null {
  const a = Number(now);
  const b = Number(before);
  if (!b) return null;
  return Math.round(((a - b) / b) * 100);
}

/** 90 minutes → "1 giờ 30 phút". */
export function hours(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} giờ` : "", m ? `${m} phút` : ""].filter(Boolean).join(" ") || "0 giờ";
}
