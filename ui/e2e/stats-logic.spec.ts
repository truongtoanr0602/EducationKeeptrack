import { test, expect } from "@playwright/test";
import { feesBasis, fromFirstMoney } from "../src/stats-api";

const month = (m: string, fees = "0", received = "0", collected = "0") => ({ month: m, feesVnd: fees, receivedVnd: received, collectedVnd: collected });

test("the six-month chart starts at the first month with any money", () => {
  const months = [month("2026-07"), month("2026-08"), month("2026-09", "0", "100000"), month("2026-10"), month("2026-11", "500000"), month("2026-12")];
  // Money received with no fees yet still counts; an empty month after the first one stays, it is a real gap.
  expect(fromFirstMoney(months).map((m) => m.month)).toEqual(["2026-09", "2026-10", "2026-11", "2026-12"]);
  // A new account keeps this month only.
  expect(fromFirstMoney([month("2026-11"), month("2026-12")]).map((m) => m.month)).toEqual(["2026-12"]);
});

test("Học phí and Thống kê say the same thing about what a month's fees count", () => {
  expect(feesBasis(true)).toBe("Buổi đã học có mặt, tính tới hôm nay");
  expect(feesBasis(false)).toBe("Buổi đã học có mặt trong tháng");
});
