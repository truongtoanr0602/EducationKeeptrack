import { test, expect, type Page } from "@playwright/test";
import { openStudentFees } from "./helpers";
import AxeBuilder from "@axe-core/playwright";
import { reminderMessage, zaloPhone } from "../src/zalo-reminder";

// The Zalo debt reminder: the app writes the text and hands it with the QR to the teacher's own Zalo; it sends nothing
// itself and keeps only "Đã nhắc <ngày>".

test("phone numbers become what zalo.me expects, and the text names the class, child, amount and transfer", () => {
  expect(zaloPhone("0901 234 567")).toBe("0901234567");
  expect(zaloPhone("+84 901-234-567")).toBe("0901234567");
  expect(zaloPhone("12345")).toBeNull();
  expect(zaloPhone(null)).toBeNull();
  const transfer = {
    amountVnd: "1500000",
    content: "HP202612AN",
    bankName: "VietinBank",
    accountNo: "123456789",
    accountName: "NGUYEN VAN AN",
    qrDataUrl: "data:image/png;base64,AAAA",
    qrHasAmount: true,
  };
  const text = reminderMessage({
    parentName: "chị Lan",
    studentName: "An",
    className: "Toán 7A",
    month: "2026-12",
    transfer,
  });
  expect(text).toContain("Chào chị Lan,");
  expect(text).toContain("lớp Toán 7A của An tính đến tháng 12/2026 còn 1.500.000");
  expect(text).toContain('nội dung "HP202612AN"');
  expect(text).toContain("đã có sẵn số tiền");
  const noQr = reminderMessage({
    parentName: null,
    studentName: "An",
    className: "Toán 7A",
    month: "2026-12",
    transfer: { ...transfer, qrDataUrl: null, qrHasAmount: false },
  });
  expect(noQr).toContain("Chào phụ huynh,");
  expect(noQr).not.toContain("QR");
});

async function write(page: Page, path: string, data: unknown, method = "POST") {
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const response = await page.request.fetch(`/api${path}`, {
    method,
    data,
    headers: { "X-CSRF-TOKEN": csrf.token },
  });
  expect(response.ok(), `${method} ${path}: ${response.status()}`).toBeTruthy();
  return response.json();
}

test("the transfer popup writes the reminder, opens the parent's Zalo and records Đã nhắc", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();

  const name = `Zalo ${Date.now()}`;
  const made = await write(page, "/classes", { name, subject: "Toán" });
  const student = await write(page, "/students", {
    name: "Bình Zalo",
    parentName: "chị Lan",
    phone: "0901 234 567",
  });
  await write(page, `/classes/${made.id}/enrollments`, { studentId: student.id, startDate: "2026-10-01" });
  const recipient = await page.request.get("/api/billing/recipient");
  if (!recipient.ok())
    await write(page, "/billing/recipient", {
      bankBin: "970415",
      bankName: "VietinBank",
      accountNo: "123456789",
      accountName: "NGUYEN VAN AN",
      version: 0,
      qrMode: "vietqr",
    });
  await write(page, `/billing/classes/${made.id}/rates`, { effectiveFrom: "2026-10-01", unitPriceVnd: "700000", version: 0 });
  const session = await write(page, `/classes/${made.id}/sessions`, {
    date: "2026-10-02",
    startTime: "18:00:00",
    endTime: "19:00:00",
    kind: "regular",
  });
  await write(page, `/classes/${made.id}/sessions/${session.id}`, { status: "held", version: 1 }, "PUT");
  await write(
    page,
    `/classes/${made.id}/sessions/${session.id}/attendance/${student.id}`,
    { status: "present", version: 0 },
    "PUT",
  );

  // zalo.me is outside the app: catch the new tab instead of loading it.
  await context.route("https://zalo.me/**", (route) => route.fulfill({ body: "zalo" }));
  await page.evaluate((id) => (window.location.hash = `#/billing/classes/${id}`), made.id);
  await openStudentFees(page, "Bình Zalo");
  const payments = page.getByRole("region", { name: "Thanh toán và công nợ", exact: true });
  const card = payments.getByRole("article", { name: "Công nợ Bình Zalo" });
  await expect(async () => {
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(card).toContainText("Tổng cần thu: 700.000", { timeout: 2000 });
  }).toPass({ timeout: 60_000 });

  await card.getByRole("button", { name: "Tạo yêu cầu chuyển khoản" }).click();
  const dialog = page.getByRole("dialog");
  const reminder = dialog.getByRole("region", { name: "Nhắc phụ huynh qua Zalo" });
  const text = reminder.getByLabel("Lời nhắc gửi phụ huynh");
  await expect(text).toHaveValue(/Chào chị Lan, học phí lớp .* của Bình Zalo tính đến tháng .* còn 700\.000/);

  // The teacher can change the words; the edited text is what gets copied.
  await text.fill("Chào chị Lan, nhắc học phí của Bình: 700.000 đ.");
  const popup = page.waitForEvent("popup");
  await reminder.getByRole("link", { name: "Mở chat Zalo 0901234567" }).click();
  expect((await popup).url()).toBe("https://zalo.me/0901234567");
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(
    "Chào chị Lan, nhắc học phí của Bình: 700.000 đ.",
  );
  await expect(reminder.getByRole("link", { name: "Tải ảnh QR" })).toHaveAttribute("download", "ma-qr-hoc-phi.png");

  // MASTER §9: no axe violations in the popup, 44px targets in the reminder.
  const axe = await new AxeBuilder({ page }).include("[role=dialog]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  expect(
    await reminder.evaluate((root) =>
      [...root.querySelectorAll("button, a[href]")]
        .filter((el) => el.getBoundingClientRect().height < 44)
        .map((el) => el.textContent),
    ),
  ).toEqual([]);
  await reminder.getByRole("button", { name: /ghi là đã nhắc hôm nay/ }).click();
  await expect(page.locator("[data-sonner-toast]").filter({ hasText: "Đã ghi nhắc học phí cho phụ huynh Bình Zalo" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toContainText(/Đã nhắc phụ huynh ngày \d{2}\/\d{2}\/\d{4}/);
  const listed = await (
    await page.request.get(`/api/billing/classes/${made.id}/reminders?month=${new Date().toISOString().slice(0, 7)}`)
  ).json();
  expect(listed.students).toEqual([
    expect.objectContaining({ studentId: student.id, count: 1, lastAmountVnd: "700000" }),
  ]);
});

test("a reminder for a student outside the class, or with no amount, is refused", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();
  const made = await write(page, "/classes", { name: `Zalo lạ ${Date.now()}`, subject: "Toán" });
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const post = (data: unknown) =>
    page.request.post(`/api/billing/classes/${made.id}/reminders`, { data, headers: { "X-CSRF-TOKEN": csrf.token } });
  expect((await post({ studentId: crypto.randomUUID(), month: "2026-12", amountVnd: "1000" })).status()).toBe(404);
  expect((await post({ studentId: crypto.randomUUID(), month: "2026-12", amountVnd: "0" })).status()).toBe(400);
  expect((await post({ studentId: crypto.randomUUID(), month: "12-2026", amountVnd: "1000" })).status()).toBe(400);
});
