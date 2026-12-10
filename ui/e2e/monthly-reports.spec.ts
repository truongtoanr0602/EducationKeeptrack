import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { openReportSlot, reportFrame } from "./helpers";

async function setup(page: Page, withFee = false) {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.REPORT_EMAIL ?? process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.evaluate(() => (window.location.hash = "#/classes"));
  await expect(page.getByRole("heading", { name: "Lớp học của tôi" })).toBeVisible();
  async function write(path: string, data: unknown, method = "POST") {
    const csrf = await (await page.request.get("/api/auth/csrf")).json();
    const response = await page.request.fetch(`/api${path}`, { method, data, headers: { "X-CSRF-TOKEN": csrf.token } });
    expect(response.ok()).toBeTruthy(); return response.json();
  }
  const classroom = await write("/classes", { name: `PDF ${Date.now()}`, subject: "Toán" });
  const student = await write("/students", { name: "An báo cáo tháng" });
  const other = await write("/students", { name: "Bình không được chọn" });
  for (const s of [student, other]) await write(`/classes/${classroom.id}/enrollments`, { studentId: s.id, startDate: "2026-10-01" });
  if (withFee) {
    await write(`/billing/classes/${classroom.id}/rates`, { effectiveFrom: "2026-10-01", unitPriceVnd: "500000", version: 0 });
    const session = await write(`/classes/${classroom.id}/sessions`, { date: "2026-10-02", startTime: "18:00:00", endTime: "19:00:00", kind: "regular" });
    await write(`/classes/${classroom.id}/sessions/${session.id}`, { status: "held", version: 1 }, "PUT");
    await write(`/classes/${classroom.id}/sessions/${session.id}/attendance/${student.id}`, { status: "present", version: 0 }, "PUT");
    await expect.poll(async () => (await (await page.request.get(`/api/billing/classes/${classroom.id}/payments?month=2026-10`)).json()).status).toBe("ready");
  }
  await page.goto(`/?reportClass=${classroom.id}&reportStudent=${student.id}&reportMonth=2026-10#/classes/${classroom.id}/reports`);
  const region = page.getByRole("region", { name: "Báo cáo PDF tháng", exact: true });
  await expect(reportFrame(region).locator(".page1")).toBeAttached();
  return { region, classroom, student, write };
}

// The report is edited on page 1 itself (round 4, Q21–Q24): "Sửa …" opens a slot, "Xong" saves it, "Xuất ảnh và PDF"
// takes a fresh preview and exports it. Exports need the R2 test bucket (TEST_S3_*), like before.
test("teacher edits the report on the page and exports only the selected student", async ({ page }) => {
  const { region, classroom, student } = await setup(page, true);
  const comment = "Tiến bộ về phân số <script>window.reportInjected=true</script>";
  const frame = reportFrame(region);
  let editor = await openReportSlot(region, "comment");
  await editor.getByLabel("Nhận xét báo cáo").fill(comment);
  // What is typed shows on the page at once.
  await expect(frame.getByText(comment, { exact: true })).toBeAttached();
  await editor.getByRole("button", { name: "Xong" }).click();
  editor = await openReportSlot(region, "roadmap");
  await editor.getByLabel("Lộ trình báo cáo").fill("Luyện 10 bài toán");
  await editor.getByRole("button", { name: "Xong" }).click();
  await expect(region.getByRole("button", { name: "Xuất ảnh và PDF", exact: true })).toBeEnabled();
  await page.reload();
  await expect(frame.getByText(comment, { exact: true })).toBeAttached();
  await expect(frame.locator("h1").filter({ hasText: "An báo cáo tháng" })).toBeAttached();
  await expect(frame.getByText("Bình không được chọn")).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.get(window, "reportInjected"))).toBeUndefined();
  await expect(frame.getByText("500.000 đ").first()).toBeAttached();
  // The payment box: the QR when the account has payment details (the local demo account), else the notice.
  await expect(frame.getByText(/^(Chưa cấu hình thông tin thanh toán\. Vui lòng liên hệ giáo viên\.|Số tiền cần chuyển)$/).first()).toBeAttached();
  await region.getByRole("button", { name: "Xuất ảnh và PDF", exact: true }).click();
  const downloadEvent = page.waitForEvent("download");
  await region.getByRole("button", { name: "Tải PDF", exact: true }).first().click();
  const downloaded = await downloadEvent; const file = await downloaded.path();
  const bytes = await readFile(file!);
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  const metadataResponse = await page.request.get(`/api/reporting/classes/${classroom.id}/students/${student.id}/months/2026-10/exports`);
  expect(metadataResponse.ok()).toBeTruthy();
  const exports = await metadataResponse.json();
  expect(exports).toHaveLength(1);
  expect(bytes.byteLength).toBe(exports[0].byteLength);
  expect(createHash("sha256").update(bytes).digest("hex").toUpperCase()).toBe(exports[0].sha256);
  await region.getByLabel("Thêm cho báo cáo").click();
  await region.getByRole("link", { name: "Đối chiếu học phí" }).click();
  await expect.poll(() => new URL(page.url()).hash).toBe(`#/billing/classes/${classroom.id}`);
  await page.goBack();
  await expect.poll(() => new URL(page.url()).hash).toBe(`#/reports/classes/${classroom.id}`);
  await page.reload();
  editor = await openReportSlot(region, "comment");
  await expect(editor.getByLabel("Nhận xét báo cáo")).toHaveValue(comment);
  // On a phone the editor is a sheet over the screen: close it before reading the rest.
  await editor.getByRole("button", { name: "Xong" }).click();
  await expect(region.getByRole("group", { name: "Tháng báo cáo" })).toContainText("Tháng 10/2026");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test("read-only access shows the saved page and still exports", async ({ page }) => {
  const { region, classroom, student, write } = await setup(page);
  const path = `/reporting/classes/${classroom.id}/students/${student.id}/months/2026-10`;
  await write(path + "/draft", { comment: "Bản đã lưu", roadmap: "Luyện đọc", emoji: "none", version: 0 }, "PUT");
  await page.route("**/api/auth/me", async route => {
    const response = await route.fetch(); const me = await response.json();
    await route.fulfill({ response, json: { ...me, access: { ...me.access, canWrite: false, status: "expired" } } });
  });
  await page.reload();
  await expect(reportFrame(region).getByText("Bản đã lưu")).toBeAttached();
  await expect(region.getByRole("button", { name: "Sửa nhận xét" })).toHaveCount(0);
  await region.getByRole("button", { name: "Xuất ảnh và PDF", exact: true }).click();
  await expect(region.getByRole("button", { name: "Tải PDF", exact: true })).toBeVisible();
  expect((await (await page.request.get(`/api${path}/draft`)).json()).version).toBe(1);
});

test("uncertain export retries the same command, and a later export takes the changed source without losing the draft", async ({ page }) => {
  const { region, classroom, student, write } = await setup(page);
  const editor = await openReportSlot(region, "comment");
  await editor.getByLabel("Nhận xét báo cáo").fill("Giữ nội dung khi lỗi nguồn");
  await editor.getByRole("button", { name: "Xong" }).click();
  await expect(region.getByRole("button", { name: "Xuất ảnh và PDF", exact: true })).toBeEnabled();
  let first: unknown;
  await page.route("**/api/reporting/**/exports", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    first = route.request().postDataJSON(); await route.fetch(); await route.abort();
  }, { times: 1 });
  await region.getByRole("button", { name: "Xuất ảnh và PDF", exact: true }).click();
  await expect(region.getByRole("button", { name: "Thử lại lệnh xuất" })).toBeVisible();
  const retry = page.waitForRequest(r => r.method() === "POST" && r.url().endsWith("/exports"));
  await region.getByRole("button", { name: "Thử lại lệnh xuất" }).click();
  expect((await retry).postDataJSON()).toEqual(first);
  await expect(region.getByRole("button", { name: "Tải PDF", exact: true })).toHaveCount(1);
  await write(`/students/${student.id}`, { name: "Tên nguồn mới", version: 1 }, "PUT");
  const refreshedPreview = page.waitForResponse(response => response.request().method() === "POST" && response.url().endsWith("/previews"));
  await region.getByRole("button", { name: "Xuất ảnh và PDF", exact: true }).click();
  expect((await refreshedPreview).ok()).toBeTruthy();
  await expect(region.getByRole("button", { name: "Tải PDF", exact: true })).toHaveCount(2);
  const kept = await openReportSlot(region, "comment");
  await expect(kept.getByLabel("Nhận xét báo cáo")).toHaveValue("Giữ nội dung khi lỗi nguồn");
  expect(new URL(page.url()).hash).toBe(`#/reports/classes/${classroom.id}`);
});
