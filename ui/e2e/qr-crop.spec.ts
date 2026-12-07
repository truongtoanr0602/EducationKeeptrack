import { test, expect, type Page } from "@playwright/test";
import { openRecipientSettings } from "./helpers";

// A picture that is not square (a bank screenshot, a photo of a printed card) must be cropped to the code before it
// can be the static QR, and the teacher chooses whether parents see a VietQR or that static QR.

async function picture(page: Page, width: number, height: number) {
  return page.evaluate(
    async ([w, h]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const c = canvas.getContext("2d")!;
      c.fillStyle = "#e2e8f0";
      c.fillRect(0, 0, w, h);
      const side = Math.min(w, h) * 0.8;
      const x = (w - side) / 2;
      const y = (h - side) / 2;
      c.fillStyle = "#fff";
      c.fillRect(x, y, side, side);
      c.fillStyle = "#000";
      const cell = side / 10;
      for (let i = 0; i < 10; i++)
        for (let j = 0; j < 10; j++)
          if ((i * 7 + j * 3) % 4 < 2)
            c.fillRect(x + i * cell, y + j * cell, cell, cell);
      const blob = await new Promise<Blob>((r) =>
        canvas.toBlob((b) => r(b!), "image/png"),
      );
      const reader = new FileReader();
      return await new Promise<string>((resolve) => {
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.readAsDataURL(blob);
      });
    },
    [width, height] as const,
  );
}

test("a tall QR picture must be cropped square, and static mode needs a QR", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const created = await page.request.post("/api/classes", {
    data: { name: `QR crop ${Date.now()}`, subject: "Toán" },
    headers: { "X-CSRF-TOKEN": csrf.token },
  });
  const classroom = await created.json();
  await page.evaluate(
    (id) => (window.location.hash = `#/classes/${id}/tuition`),
    classroom.id,
  );
  const settings = await openRecipientSettings(
    page.getByRole("region", { name: "Thanh toán và công nợ", exact: true }),
  );
  const bank = settings.getByRole("combobox", { name: "Ngân hàng" });
  await expect(bank).toBeEnabled();
  await bank.fill("vietin");
  await settings.getByRole("option", { name: /VietinBank/ }).click();
  await settings.getByLabel("Số tài khoản", { exact: true }).fill("123456789");
  await settings.getByLabel("Tên chủ tài khoản").fill("Nguyễn Văn An");

  // Static mode without any QR is stopped before it reaches the server.
  await settings.getByRole("button", { name: "Xóa QR tĩnh khi lưu" }).click();
  await settings.getByRole("radio", { name: /^QR tĩnh/ }).check();
  await settings
    .getByRole("button", { name: "Lưu tài khoản nhận tiền", exact: true })
    .click();
  await expect(settings).toContainText("Chế độ QR tĩnh cần ảnh QR ngân hàng");

  // A tall picture opens the cropper; cancelling it leaves no picture.
  const upload = settings.getByLabel(/QR ngân hàng tĩnh/);
  const tall = Buffer.from(await picture(page, 400, 800), "base64");
  await upload.setInputFiles({ name: "qr.png", mimeType: "image/png", buffer: tall });
  const cropper = page.getByRole("dialog", { name: "Cắt ảnh QR" });
  await expect(cropper).toContainText("Ảnh chưa vuông");
  await expect(cropper).toContainText("Ảnh gốc 400×800 · vùng giữ lại 400×400");
  await cropper.getByRole("button", { name: "Hủy" }).click();
  await expect(cropper).toHaveCount(0);
  await expect(settings.getByRole("img", { name: "Xem trước QR tĩnh" })).toHaveCount(0);

  // Again, this time shrink the square, move it with the keyboard and keep it.
  await upload.setInputFiles({ name: "qr.png", mimeType: "image/png", buffer: tall });
  await expect(cropper).toBeVisible();
  await cropper.getByRole("slider", { name: "Cỡ khung" }).fill("340");
  await cropper.getByRole("slider", { name: "Vị trí khung cắt" }).press("ArrowDown");
  await expect(cropper).toContainText("vùng giữ lại 340×340");
  await cropper.getByRole("button", { name: "Dùng ảnh đã cắt" }).click();
  await expect(cropper).toHaveCount(0);
  const preview = settings.getByRole("img", { name: "Xem trước QR tĩnh" });
  await expect(preview).toBeVisible();
  const size = await preview.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  });
  expect(size).toEqual([340, 340]);

  await settings
    .getByRole("button", { name: "Lưu tài khoản nhận tiền", exact: true })
    .click();
  await expect
    .poll(async () => {
      const r = await (await page.request.get("/api/billing/recipient")).json();
      return [r.qrMode, r.hasStaticQr];
    })
    .toEqual(["static", true]);

  // The sample QR is the uploaded picture, said to be chosen rather than a fallback.
  await settings.getByLabel(/Số tiền/).fill("150000");
  await settings.getByRole("button", { name: /Tạo QR mẫu/ }).click();
  await expect(settings).toContainText("Bạn đã chọn QR tĩnh");

  // A square picture is used as it is, without the cropper; "Cắt lại ảnh QR" still offers it.
  const square = Buffer.from(await picture(page, 300, 300), "base64");
  await upload.setInputFiles({ name: "qr2.png", mimeType: "image/png", buffer: square });
  await expect(preview).toBeVisible();
  await expect(cropper).toHaveCount(0);
  await settings.getByRole("button", { name: "Cắt lại ảnh QR" }).click();
  await expect(cropper).toContainText("Kéo khung vuông");
  await cropper.getByRole("button", { name: "Hủy" }).click();

  // Leave the shared demo account on VietQR for the other specs.
  const current = await (await page.request.get("/api/billing/recipient")).json();
  const reset = await page.request.post("/api/billing/recipient", {
    data: { ...current, staticQrBase64: null, qrMode: "vietqr" },
    headers: { "X-CSRF-TOKEN": csrf.token },
  });
  expect(reset.ok()).toBeTruthy();
});
