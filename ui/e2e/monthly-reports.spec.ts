import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { openReportDraft, openReportPreview } from "./helpers";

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
  await expect(region.getByLabel("Nhận xét báo cáo")).toBeVisible();
  return { region, classroom, student, write };
}

test("teacher edits monthly draft, previews and downloads only selected student", async ({ page }) => {
  const { region, classroom, student } = await setup(page, true);
  const comment = "Tiến bộ về phân số <script>window.reportInjected=true</script>";
  const draft = await openReportDraft(region);
  await draft.getByLabel("Nhận xét báo cáo").fill(comment);
  await draft.getByLabel("Lộ trình báo cáo").fill("Luyện 10 bài toán");
  // Written in the report itself; until it is saved the preview stays disabled.
  await expect(region.getByRole("button", { name: "Xem trước báo cáo", exact: true })).toBeDisabled();
  await draft.getByRole("button", { name: "Lưu bản nháp báo cáo" }).click();
  await expect(region.getByRole("button", { name: "Xem trước báo cáo", exact: true })).toBeEnabled();
  const preview = await openReportPreview(region);
  // A phone opens the preview in its own tab (a frame inside the sheet does not scroll by touch); the page is
  // checked through the same frame either way, it is only hidden on a phone.
  const phone = (page.viewportSize()?.width ?? 1280) < 768;
  if (phone) await expect(preview.getByRole("link", { name: "Mở xem trước toàn màn hình" })).toBeVisible();
  const frame = page.frameLocator('iframe[title="Xem trước báo cáo tháng"]');
  await expect(frame.getByText(comment, { exact: true })).toBeAttached();
  await expect(frame.locator(".kv").filter({ hasText: /Họ và tên\s*An báo cáo tháng/ })).toBeAttached();
  await expect(frame.getByText("Bình không được chọn")).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.get(window, "reportInjected"))).toBeUndefined();
  await expect(preview.getByText("Tổng cần thu: 500.000 đồng", { exact: true })).toBeVisible();
  await expect(preview.getByText("Chưa cấu hình thông tin thanh toán. Vui lòng liên hệ giáo viên.")).toBeVisible();
  await preview.getByRole("button", { name: "Xuất PDF", exact: true }).click();
  // A saved export closes the preview.
  await expect(preview).toHaveCount(0);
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
  await region.getByRole("link", { name: "Đối chiếu học phí" }).click();
  await expect.poll(() => new URL(page.url()).hash).toBe(`#/classes/${classroom.id}/tuition`);
  await page.goBack();
  await expect.poll(() => new URL(page.url()).hash).toBe(`#/classes/${classroom.id}/reports`);
  await page.reload();
  await expect(region.getByLabel("Nhận xét báo cáo")).toHaveValue(comment);
  await expect(region.getByRole("group", { name: "Tháng báo cáo" })).toContainText("Tháng 10/2026");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
});

test("read-only access keeps saved preview and export available", async ({ page }) => {
  const { region, classroom, student, write } = await setup(page);
  const path = `/reporting/classes/${classroom.id}/students/${student.id}/months/2026-10`;
  await write(path + "/draft", { comment: "Bản đã lưu", roadmap: "Luyện đọc", emoji: "none", version: 0 }, "PUT");
  await page.route("**/api/auth/me", async route => {
    const response = await route.fetch(); const me = await response.json();
    await route.fulfill({ response, json: { ...me, access: { ...me.access, canWrite: false, status: "expired" } } });
  });
  await page.reload();
  const readOnly = await openReportDraft(region);
  await expect(readOnly.getByLabel("Nhận xét báo cáo")).toBeDisabled();
  await page.keyboard.press("Escape");
  const preview = await openReportPreview(region);
  await preview.getByRole("button", { name: "Xuất PDF", exact: true }).click();
  await expect(region.getByRole("button", { name: "Tải PDF", exact: true })).toBeVisible();
  const reopened = await openReportDraft(region);
  await expect(reopened.getByLabel("Nhận xét báo cáo")).toBeDisabled();
  expect((await (await page.request.get(`/api${path}/draft`)).json()).version).toBe(1);
});

test("uncertain export retries same command and source conflict preserves draft", async ({ page }) => {
  const { region, classroom, student, write } = await setup(page);
  const draft = await openReportDraft(region);
  await draft.getByLabel("Nhận xét báo cáo").fill("Giữ nội dung khi lỗi nguồn");
  await draft.getByRole("button", { name: "Lưu bản nháp báo cáo" }).click();
  const preview = await openReportPreview(region);
  let first: unknown;
  await page.route("**/api/reporting/**/exports", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    first = route.request().postDataJSON(); await route.fetch(); await route.abort();
  }, { times: 1 });
  await preview.getByRole("button", { name: "Xuất PDF", exact: true }).click();
  await expect(preview.getByRole("button", { name: "Thử lại lệnh xuất" })).toBeVisible();
  const retry = page.waitForRequest(r => r.method() === "POST" && r.url().endsWith("/exports"));
  await preview.getByRole("button", { name: "Thử lại lệnh xuất" }).click();
  expect((await retry).postDataJSON()).toEqual(first);
  await expect(region.getByRole("button", { name: "Tải PDF", exact: true })).toHaveCount(1);
  const refreshedPreview = page.waitForResponse(response => response.request().method() === "POST" && response.url().endsWith("/previews"));
  const second = await openReportPreview(region);
  expect((await refreshedPreview).ok()).toBeTruthy();
  await write(`/students/${student.id}`, { name: "Tên nguồn mới", version: 1 }, "PUT");
  await second.getByRole("button", { name: "Xuất PDF", exact: true }).click();
  // The source changed, so the preview is dropped and the error shows on the page; the draft is kept.
  await expect(region.getByRole("alert")).toContainText("làm mới");
  const kept = await openReportDraft(region);
  await expect(kept.getByLabel("Nhận xét báo cáo")).toHaveValue("Giữ nội dung khi lỗi nguồn");
  expect(new URL(page.url()).hash).toBe(`#/classes/${classroom.id}/reports`);
});
