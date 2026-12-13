import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Thống kê (round 4, Q5–Q6): reached from the sidebar on a computer, from Học phí and Hôm nay on a phone; the month's
// money, six months of receipts, who to remind, teaching time, frequent absences, students in and out, and each class.
test("Thống kê shows the month across classes, one class on its own, and fits a phone", async ({ page }, info) => {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" }).first()).toBeAttached();

  async function write(path: string, data: unknown, method = "POST") {
    const csrf = await (await page.request.get("/api/auth/csrf")).json();
    const response = await page.request.fetch(`/api${path}`, { method, data, headers: { "X-CSRF-TOKEN": csrf.token } });
    expect(response.ok()).toBeTruthy();
    return response.json();
  }
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date()).slice(0, 7);
  const name = `Thống kê ${Date.now()}`;
  const classroom = await write("/classes", { name, subject: "Toán" });
  const student = await write("/students", { name: `Vắng nhiều ${Date.now()}` });
  await write(`/classes/${classroom.id}/enrollments`, { studentId: student.id, startDate: `${month}-01` });
  for (const day of ["01", "02", "03"]) {
    const session = await write(`/classes/${classroom.id}/sessions`, { date: `${month}-${day}`, startTime: "18:00:00", endTime: "19:30:00", kind: "regular" });
    await write(`/classes/${classroom.id}/sessions/${session.id}`, { status: "held", version: 1 }, "PUT");
    await write(`/classes/${classroom.id}/sessions/${session.id}/attendance/${student.id}`, { status: "absent", version: 0 }, "PUT");
  }

  // Phone: from the top of Học phí. Computer: from the sidebar.
  if (info.project.name === "mobile") {
    await page.evaluate(() => (window.location.hash = "#/billing"));
    await page.getByRole("link", { name: "Thống kê", exact: true }).click();
    await expect(page.getByRole("navigation", { name: "Điều hướng nhanh" }).getByRole("link")).toHaveCount(4);
  } else {
    await page.getByRole("navigation", { name: "Không gian giảng dạy" }).getByRole("link", { name: "Thống kê" }).click();
  }
  await expect(page).toHaveURL(/#\/stats$/);
  await expect(page.getByRole("heading", { name: "Thu 6 tháng gần đây" })).toBeVisible();
  // Up to six months, from the first one with any money (empty months before it are dropped), ending on this month.
  const months = page.getByRole("table", { name: "Học phí và tiền đã thu cho học phí của từng tháng" }).locator("tbody tr");
  await expect(months.last()).toHaveAttribute("aria-current", "true");
  expect(await months.count()).toBeLessThanOrEqual(6);
  // All classes: the list shows the first few (earlier runs on the demo account add more), so only that it is there.
  await expect(page.getByRole("region", { name: "Chuyên cần" }).getByRole("listitem").first()).toContainText("Vắng");

  // One class: its row, its teaching time and the detailed reconciliation.
  await page.getByRole("region", { name: "Theo lớp" }).getByRole("link", { name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#/stats/classes/${classroom.id}$`));
  await expect(page.getByRole("heading", { name: `Thống kê lớp ${name}` })).toBeAttached();
  await expect(page.getByRole("region", { name: "Giờ dạy" })).toContainText("4 giờ 30 phút");
  await expect(page.getByRole("region", { name: "Chuyên cần" }).getByRole("listitem").filter({ hasText: student.name })).toContainText("Vắng 3/3 buổi");
  await expect(page.getByRole("region", { name: "Học sinh vào và nghỉ" })).toContainText(student.name);
  await expect(page.getByRole("region", { name: "Đối soát chi tiết" })).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  const result = await new AxeBuilder({ page }).include(".stats-screen").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
});
