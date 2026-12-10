import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openReportSlot, reportFrame } from "./helpers";

// Báo cáo tháng edited on page 1 (round 4, Q21–Q24). Runs without the R2 bucket: the export itself is mocked here; the real
// export is covered by monthly-reports.spec with TEST_S3_*.
async function setup(page: Page) {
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
  const classroom = await write("/classes", { name: `Sửa trên trang ${Date.now()}`, subject: "Toán" });
  const student = await write("/students", { name: "An sửa trên trang" });
  await write(`/classes/${classroom.id}/enrollments`, { studentId: student.id, startDate: "2026-10-01" });
  await write(`/billing/classes/${classroom.id}/rates`, { effectiveFrom: "2026-10-01", unitPriceVnd: "500000", version: 0 });
  const session = await write(`/classes/${classroom.id}/sessions`, { date: "2026-10-02", startTime: "18:00:00", endTime: "19:00:00", kind: "regular" });
  await write(`/classes/${classroom.id}/sessions/${session.id}`, { status: "held", version: 1 }, "PUT");
  await write(`/classes/${classroom.id}/sessions/${session.id}/attendance/${student.id}`, { status: "present", version: 0 }, "PUT");
  await expect.poll(async () => (await (await page.request.get(`/api/billing/classes/${classroom.id}/payments?month=2026-10`)).json()).status).toBe("ready");
  const path = `/api/reporting/classes/${classroom.id}/students/${student.id}/months/2026-10`;
  await page.goto(`/?reportClass=${classroom.id}&reportStudent=${student.id}&reportMonth=2026-10#/classes/${classroom.id}/reports`);
  const region = page.getByRole("region", { name: "Báo cáo PDF tháng", exact: true });
  await expect(reportFrame(region).locator(".page1")).toBeAttached();
  return { region, classroom, student, path };
}

test("the teacher writes on page 1 itself, the page shows it at once, and it is saved", async ({ page }) => {
  const { region, classroom, path } = await setup(page);
  const frame = reportFrame(region);
  // Empty slots say what goes there; the data parts link to where they change.
  await expect(frame.getByText("Bấm để viết nhận xét cho phụ huynh")).toBeAttached();
  await expect(region.getByRole("link", { name: "Sửa ở Điểm danh" })).toHaveAttribute("href", `#/classes/${classroom.id}/sessions`);
  await expect(region.getByRole("link", { name: "Sửa ở Học phí" })).toHaveAttribute("href", /tuitionStudent=.*#\/billing\/classes\//);

  let editor = await openReportSlot(region, "comment");
  await editor.getByLabel("Nhận xét báo cáo").fill("Em chăm chỉ, tiến bộ phần phân số.");
  await expect(frame.getByText("Em chăm chỉ, tiến bộ phần phân số.")).toBeAttached();
  await expect(editor.getByText("vừa trang 1")).toBeVisible();
  await editor.getByRole("button", { name: "Xong" }).click();
  await expect.poll(async () => (await (await page.request.get(`${path}/draft`)).json()).comment).toBe("Em chăm chỉ, tiến bộ phần phân số.");

  // The name is laid out by the server: after saving, the page is loaded again with it.
  editor = await openReportSlot(region, "header");
  await editor.getByLabel("Tên hiển thị trên báo cáo").fill("Bé An");
  await editor.getByRole("button", { name: "Xong" }).click();
  await expect(frame.locator(".page1 h1")).toContainText("Bé An");

  // Page 2 opens from the "⋯" of the action bar.
  await region.getByLabel("Thêm cho báo cáo").click();
  await region.getByRole("button", { name: "Mở trang 2" }).click();
  await expect(frame.locator(".detail")).toBeVisible();

  await page.reload();
  await expect(frame.getByText("Em chăm chỉ, tiến bộ phần phân số.")).toBeAttached();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  const result = await new AxeBuilder({ page }).include(".monthly-reports").exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
});

test("Xuất ảnh và PDF takes a fresh preview, and a lost answer is retried with the same command", async ({ page }) => {
  const { region } = await setup(page);
  const saved = { id: crypto.randomUUID(), state: "ready", createdAt: new Date().toISOString(), byteLength: 1000, sha256: "AB", draftVersion: 0, sourceStamp: "s", warnings: [], hasImage: true, freshness: { state: "current", changes: [] } };
  const bodies: unknown[] = [];
  await page.route("**/api/reporting/**/exports", async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: bodies.length > 1 ? [saved] : [] });
    bodies.push(route.request().postDataJSON());
    // The first answer is lost on the way; the second is the saved export.
    if (bodies.length === 1) return route.abort();
    return route.fulfill({ status: 201, json: saved });
  });
  const preview = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/previews"));
  await region.getByRole("button", { name: "Xuất ảnh và PDF", exact: true }).click();
  expect((await preview).ok()).toBeTruthy();
  await expect(region.getByRole("button", { name: "Thử lại lệnh xuất" })).toBeVisible();
  await region.getByRole("button", { name: "Thử lại lệnh xuất" }).click();
  await expect(region.getByRole("button", { name: "Tải PDF", exact: true })).toHaveCount(1);
  expect(bodies[1]).toEqual(bodies[0]);
  await expect(region.getByRole("button", { name: "Xuất ảnh và PDF", exact: true })).toBeVisible();
});

test("without write access the page shows no edit buttons", async ({ page }) => {
  const { region } = await setup(page);
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    await route.fulfill({ response, json: { ...me, access: { ...me.access, canWrite: false, status: "expired" } } });
  });
  await page.reload();
  await expect(reportFrame(region).locator(".page1")).toBeAttached();
  await expect(region.getByRole("button", { name: /^Sửa / })).toHaveCount(0);
  await expect(region.getByRole("button", { name: "Xuất ảnh và PDF", exact: true })).toBeEnabled();
});
