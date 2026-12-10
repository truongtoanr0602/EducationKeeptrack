import { api } from "./api";

export type StatsMoney = { month: string; feesVnd: string; receivedVnd: string };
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
};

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
