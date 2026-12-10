import { test, expect } from "@playwright/test";
import { href, parse } from "../src/router";

// ADR 0009: three class tabs, Học tập in three areas, the class fee and report screens under Học phí and Báo cáo.
// Every link a teacher may have saved still opens the same screen at its new address.
const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
const to = (hash: string) => href(parse(hash));

test.describe("routes (phase 4)", () => {
  test("the class fee and report screens live under Học phí and Báo cáo", () => {
    expect(to(`#/classes/${id}/tuition`)).toBe(`#/billing/classes/${id}`);
    expect(to(`#/classes/${id}/reports`)).toBe(`#/reports/classes/${id}`);
    expect(to(`#/billing/classes/${id}`)).toBe(`#/billing/classes/${id}`);
    expect(to(`#/reports/classes/${id}`)).toBe(`#/reports/classes/${id}`);
    expect(to("#/billing")).toBe("#/billing");
    expect(to("#/billing/classes/not-a-guid")).toBe("#/billing");
  });

  test("Thống kê opens for every class or for one class (round 4)", () => {
    expect(to("#/stats")).toBe("#/stats");
    expect(to(`#/stats/classes/${id}`)).toBe(`#/stats/classes/${id}`);
    expect(to("#/stats/classes/not-a-guid")).toBe("#/stats");
  });

  test("the class keeps Lịch, Học sinh and Học tập, and opens on Lịch", () => {
    expect(to(`#${id}`)).toBe(`#/classes/${id}/sessions`);
    expect(to(`#/classes/${id}/students`)).toBe(`#/classes/${id}/students`);
    expect(to(`#/classes/${id}/unknown`)).toBe(`#/classes/${id}/sessions`);
    expect(to(`#/classes/${id}/learning`)).toBe(`#/classes/${id}/learning/content`);
  });

  test("Học tập: Nội dung, Kiểm tra and Tiến bộ, each tab in one area", () => {
    for (const [tab, area] of [
      ["curriculum", "content"],
      ["lessons", "content"],
      ["materials", "content"],
      ["exams", "tests"],
      ["questions", "tests"],
      ["assessments", "progress"],
      ["competency", "progress"],
      ["plans", "progress"],
    ])
      expect(to(`#/classes/${id}/learning/${area}/${tab}`)).toBe(
        `#/classes/${id}/learning/${area}/${tab}`,
      );
    // A tab given under the wrong area goes to its own area.
    expect(to(`#/classes/${id}/learning/content/exams`)).toBe(`#/classes/${id}/learning/tests/exams`);
  });

  test("every older Học tập link opens the same screen", () => {
    const cases: [string, string][] = [
      // Before 20/11/2026: one section per area.
      [`#/classes/${id}/assessments`, "progress/assessments"],
      [`#/classes/${id}/program`, "tests"],
      [`#/classes/${id}/program/lessons`, "content/lessons"],
      [`#/classes/${id}/program/exams`, "tests/exams"],
      [`#/classes/${id}/personalization`, "content/materials"],
      [`#/classes/${id}/personalization/plans`, "progress/plans"],
      [`#/classes/${id}/personalization/curriculum`, "content/curriculum"],
      [`#/classes/${id}/personalization/competency`, "progress/competency"],
      // 22/11/2026 to 09/12/2026: #/classes/<id>/learning/<old area>/<tab>.
      [`#/classes/${id}/learning/assessments`, "progress/assessments"],
      [`#/classes/${id}/learning/program/questions`, "tests/questions"],
      [`#/classes/${id}/learning/program/lessons`, "content/lessons"],
      [`#/classes/${id}/learning/program/competency`, "progress/competency"],
      [`#/classes/${id}/learning/personalization`, "content/materials"],
      [`#/classes/${id}/learning/personalization/plans`, "progress/plans"],
    ];
    for (const [old, now] of cases)
      expect(to(old), old).toBe(`#/classes/${id}/learning/${now}`);
  });
});
