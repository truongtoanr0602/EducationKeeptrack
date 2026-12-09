import { test, expect } from "@playwright/test";
import { openRecipientSettings, classIdOf, openSection, openStudentFees } from "./helpers";

test("recipient preview and QR modes retain manual instructions without recording money", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.evaluate(() => (window.location.hash = "#/classes"));
  await page.getByRole("button", { name: "Tạo lớp mới", exact: true }).click();
  const name = `Lớp QR ${Date.now()}`;
  await page.getByLabel("Tên lớp", { exact: true }).fill(name);
  await page.getByLabel("Môn học", { exact: true }).fill("Toán");
  await page.getByRole("button", { name: "Lưu lớp", exact: true }).click();
  await page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name, exact: true }) })
    .getByRole("link")
    .click();
  // A class opens on Lịch; the roster is the Học sinh tab.
  await page.locator("nav:visible").getByRole("link", { name: "Học sinh", exact: true }).first().click();
  await page
    .getByRole("button", { name: "Thêm học sinh mới", exact: true })
    .click();
  await page.getByLabel("Tên học sinh", { exact: true }).fill("An QR");
  await page.getByLabel("Ngày bắt đầu", { exact: true }).fill("2026-10-01");
  await page.getByRole("button", { name: "Lưu học sinh", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "An QR", exact: true }),
  ).toBeVisible();
  await openSection(page, "tuition");
  const settings = await openRecipientSettings(
    page.getByRole("region", { name: "Thanh toán và công nợ", exact: true }),
  );
  const bank = settings.getByRole("combobox", { name: "Ngân hàng" });
  await expect(bank).toBeEnabled();
  await bank.fill("vietin");
  await settings.getByRole("option", { name: /VietinBank/ }).click();
  await settings.getByLabel("Số tài khoản", { exact: true }).fill("123456789");
  await settings.getByLabel("Tên chủ tài khoản").fill("Nguyễn Văn An");
  await expect(settings).toContainText(
    "Xem trước người nhận: VietinBank · 123456789 · NGUYEN VAN AN",
  );
  await settings
    .getByRole("button", { name: "Lưu tài khoản nhận tiền", exact: true })
    .click();
  await expect(
    settings.getByRole("button", {
      name: "Lưu tài khoản nhận tiền",
      exact: true,
    }),
  ).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(settings).toHaveCount(0);
  const classId = classIdOf(page);
  const students = await (
    await page.request.get(`/api/classes/${classId}/enrollments`)
  ).json();
  const studentId = students[0].studentId;
  async function write(path: string, data: unknown, method = "POST") {
    const csrf = await (await page.request.get("/api/auth/csrf")).json();
    const response = await page.request.fetch(`/api${path}`, {
      method,
      data,
      headers: { "X-CSRF-TOKEN": csrf.token },
    });
    expect(response.ok()).toBeTruthy();
    return response.json();
  }
  await write(`/billing/classes/${classId}/rates`, {
    effectiveFrom: "2026-10-01",
    unitPriceVnd: "700000",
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
    `/classes/${classId}/sessions/${session.id}/attendance/${studentId}`,
    { status: "present", version: 0 },
    "PUT",
  );
  const payments = page.getByRole("region", {
    name: "Thanh toán và công nợ",
    exact: true,
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await openStudentFees(page, "An QR");
  const student = payments.getByRole("article", { name: "Công nợ An QR" });
  const request = student.getByRole("region", {
    name: /^Yêu cầu chuyển khoản/,
  });
  await expect(student).toContainText("Tổng cần thu: 700.000");
  // The transfer request opens in a dialog; closing it drops the code.
  const qr = page.getByRole("dialog");
  const report = await (
    await page.request.get(
      `/api/billing/classes/${classId}/payments?month=2026-10`,
    )
  ).json();
  const recipient = await (
    await page.request.get("/api/billing/recipient")
  ).json();
  let kind = "vietqr";
  let mode = "vietqr";
  let brokenImage = false;
  await page.route("**/transfer-request", (route) =>
    route.fulfill({
      json: {
        ...recipient,
        recipientVersion: recipient.version,
        version: report.version,
        amountVnd: "700000",
        content: "HP202610AN",
        qrKind: kind,
        qrMode: mode,
        staticQrDataUrl:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZWQAAAAASUVORK5CYII=",
        qrDataUrl: brokenImage
          ? "data:image/png;base64,AAAA"
          : kind === "manual"
            ? null
            : "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZWQAAAAASUVORK5CYII=",
      },
    }),
  );
  await request
    .getByRole("button", { name: "Tạo yêu cầu chuyển khoản" })
    .click();
  await expect(qr).toContainText("VietQR có số tiền và nội dung");
  await expect(
    qr.getByRole("img", { name: "VietQR chuyển khoản" }),
  ).toBeVisible();
  for (const fallback of ["static", "manual"]) {
    await page.keyboard.press("Escape");
    await expect(qr).toHaveCount(0);
    kind = fallback;
    await request
      .getByRole("button", { name: "Tạo yêu cầu chuyển khoản" })
      .click();
    await expect(qr).toContainText(
      fallback === "static"
        ? "QR tĩnh — tự nhập số tiền và nội dung"
        : "Chuyển khoản thủ công — tự nhập đầy đủ thông tin",
    );
    await expect(qr.getByRole("alert")).toContainText("tự nhập đúng số tiền");
    // The static QR sits inside the notice that VietQR is not usable.
    await expect(
      qr.getByRole("alert").getByRole("img", { name: "QR ngân hàng tĩnh" }),
    ).toHaveCount(fallback === "static" ? 1 : 0);
    await expect(qr).toContainText("Số tiền chuyển: 700.000");
    await expect(qr).toContainText("Người nhận: NGUYEN VAN AN");
    await expect(qr).toContainText("Nội dung: HP202610AN");
  }
  await page.keyboard.press("Escape");
  await expect(qr).toHaveCount(0);
  await expect(student).toContainText("Chưa ghi nhận tiền.");
  kind = "vietqr";
  brokenImage = true;
  await request
    .getByRole("button", { name: "Tạo yêu cầu chuyển khoản" })
    .click();
  await expect(qr).toContainText("QR tĩnh — tự nhập số tiền và nội dung");
  await expect(
    qr.getByRole("alert").getByRole("img", { name: "QR ngân hàng tĩnh" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(qr).toHaveCount(0);
  // The teacher chose the static QR: it is the code itself, with no error notice.
  kind = "static";
  mode = "static";
  brokenImage = false;
  await request
    .getByRole("button", { name: "Tạo yêu cầu chuyển khoản" })
    .click();
  await expect(qr).toContainText(
    "QR tĩnh của ngân hàng — phụ huynh tự nhập số tiền và nội dung",
  );
  await expect(qr.getByRole("alert")).toHaveCount(0);
  await expect(
    qr.getByRole("img", { name: "QR ngân hàng tĩnh" }),
  ).toBeVisible();
  await expect(qr).toContainText("Số tiền chuyển: 700.000");
  await page.keyboard.press("Escape");
  await expect(qr).toHaveCount(0);
  mode = "vietqr";
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByText("Nội dung: HP202610AN")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
});
