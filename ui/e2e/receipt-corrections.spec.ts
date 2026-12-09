import { test, expect } from "@playwright/test";
import { openPaymentHistory, openReceiptForm, submitReceipt, openStudentFees } from "./helpers";

test("receipt corrections preserve history and restore balances after reload", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.evaluate(() => (window.location.hash = "#/classes"));
  await expect(
    page.getByRole("heading", { name: "Lớp học của tôi" }),
  ).toBeVisible();
  async function write(path: string, data: unknown, method = "POST") {
    const csrf = await (await page.request.get("/api/auth/csrf")).json();
    const response = await page.request.fetch(`/api${path}`, {
      method,
      headers: { "X-CSRF-TOKEN": csrf.token },
      data,
    });
    expect(response.ok()).toBeTruthy();
    return response.json();
  }
  const classroom = await write("/classes", {
    name: `Sửa thu ${Date.now()}`,
    subject: "Toán",
  });
  const student = await write("/students", { name: "An sửa thu" });
  const classId = classroom.id;
  await write(`/classes/${classId}/enrollments`, {
    studentId: student.id,
    startDate: "2026-10-01",
  });
  await write(`/billing/classes/${classId}/rates`, {
    effectiveFrom: "2026-10-01",
    unitPriceVnd: "500000",
    version: 0,
  });
  const session = await write(`/classes/${classId}/sessions`, {
    date: "2026-10-02",
    startTime: "18:00:00",
    endTime: "19:00:00",
    kind: "regular",
  });
  await write(
    `/classes/${classId}/sessions/${session.id}`,
    { status: "held", version: 1 },
    "PUT",
  );
  await write(
    `/classes/${classId}/sessions/${session.id}/attendance/${student.id}`,
    { status: "present", version: 0 },
    "PUT",
  );
  await page.goto(`/?tuitionMonth=2026-10#/classes/${classId}/tuition`, {
    waitUntil: "domcontentloaded",
  });
  await openStudentFees(page, "An sửa thu");
  const card = page.getByRole("article", { name: "Công nợ An sửa thu" });
  await expect(
    card.getByText("Tổng cần thu: 500.000", { exact: false }),
  ).toBeVisible();
  const receipt = await openReceiptForm(card);
  await receipt.getByLabel("Số tiền nhận (đồng)").fill("500000");
  await submitReceipt(receipt);
  await expect(
    card.getByText("Tổng cần thu: 0", { exact: false }),
  ).toBeVisible();
  // The receipt was typed wrong: open the history, the receipt, and fix it inside the same sheet.
  let sheet = await openPaymentHistory(card);
  const rows = () => sheet.getByRole("list", { name: "Các lần thu tiền" });
  await rows().getByRole("button").first().click();
  await sheet
    .getByRole("button", { name: "Sửa khoản nhận tiền", exact: true })
    .click();
  const form = sheet.getByRole("form", { name: "Sửa hoặc hủy khoản nhận tiền" });
  await form.getByLabel("Số tiền thay thế (đồng)").fill("200000");
  await form.getByLabel("Ngày thực nhận thay thế").fill("2026-10-08");
  await form
    .getByRole("button", { name: "Lưu sửa khoản nhận tiền", exact: true })
    .click();
  await expect(form.getByRole("alert")).toContainText("lý do");
  await form.getByLabel("Lý do sửa/hủy").fill("Nhập nhầm tiền và ngày");
  await page.route(
    "**/api/billing/classes/*/payments/*/corrections",
    async (route) => {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      await route.abort("failed");
    },
  );
  await form
    .getByRole("button", { name: "Lưu sửa khoản nhận tiền", exact: true })
    .click();
  await expect(form.getByRole("alert")).toContainText("chưa rõ");
  await page.unroute("**/api/billing/classes/*/payments/*/corrections");
  await form
    .getByRole("button", { name: "Thử lại sửa/hủy", exact: true })
    .click();
  // Back on the list: the original is struck through as replaced, the replacement is active.
  await expect(rows().getByRole("listitem")).toHaveCount(2);
  await expect(
    sheet.getByRole("group", { name: "Tóm tắt học phí" }),
  ).toContainText("1 đã huỷ hoặc sửa");
  // The page behind is hidden from assistive tech while the sheet is open: close it to read the card.
  await page.keyboard.press("Escape");
  await expect(
    card.getByText("Tổng cần thu: 300.000", { exact: false }),
  ).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(
    card.getByText("Tổng cần thu: 300.000", { exact: false }),
  ).toBeVisible();
  sheet = await openPaymentHistory(card);
  await expect(rows()).toContainText("08/10/2026");
  await rows()
    .getByRole("button", { name: /Đã thay thế/ })
    .click();
  await expect(sheet).toContainText("Nhập nhầm tiền và ngày");
  await sheet
    .getByRole("button", { name: "Xem trước/sau", exact: true })
    .click();
  await expect(
    sheet.getByRole("table", { name: "Đối chiếu trước/sau" }),
  ).toContainText("500.000");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
  await sheet.getByRole("button", { name: "Quay lại" }).click();
  await rows()
    .getByRole("button", { name: /Có hiệu lực/ })
    .click();
  await sheet
    .getByRole("button", { name: "Hủy khoản nhận tiền", exact: true })
    .click();
  const cancel = sheet.getByRole("form", {
    name: "Sửa hoặc hủy khoản nhận tiền",
  });
  await cancel.getByLabel("Lý do sửa/hủy").fill("Khoản nhận bị trùng");
  await cancel
    .getByRole("button", { name: "Xác nhận hủy khoản nhận tiền", exact: true })
    .click();
  // Saved: the sheet is back on the list with no receipt left in force.
  await expect(
    sheet.getByRole("group", { name: "Tóm tắt học phí" }),
  ).toContainText("0 lần");
  await expect(rows().getByRole("button", { name: /Có hiệu lực/ })).toHaveCount(0);
  // One Escape closes the sheet, even though the button that had the focus is gone.
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(
    card.getByText("Tổng cần thu: 500.000", { exact: false }),
  ).toBeVisible();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(
    card.getByText("Tổng cần thu: 500.000", { exact: false }),
  ).toBeVisible();
  sheet = await openPaymentHistory(card);
  await expect(
    sheet.getByRole("group", { name: "Tóm tắt học phí" }),
  ).toContainText("0 lần");
  await rows()
    .getByRole("button", { name: /Đã hủy/ })
    .click();
  await expect(sheet).toContainText("Khoản nhận bị trùng");
  // Nothing left to fix on a cancelled receipt.
  await expect(
    sheet.getByRole("button", { name: "Sửa khoản nhận tiền", exact: true }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});
