import { test, expect } from "@playwright/test";
import { pickMonth } from "./helpers";

// PDF storage (R2) is not needed here: the reporting API and the file download are stubbed so the
// test checks what the screen does with them: which export is chosen, that it is downloaded, and that Zalo opens
// on the parent's chat. Nothing goes through the Web Share sheet (no nearby sharing).
test("Hóa đơn downloads or sends via Zalo the up-to-date monthly report PDF of the student", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();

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
  const stamp = Date.now();
  const studentName = `Bình chia sẻ ${stamp}`;
  const classroom = await write("/classes", {
    name: `Chia sẻ ${stamp}`,
    subject: "Toán",
  });
  const student = await write("/students", {
    name: studentName,
    phone: "0901 234 567",
  });
  await write(`/classes/${classroom.id}/enrollments`, {
    studentId: student.id,
    startDate: "2026-10-01",
  });
  await write(`/billing/classes/${classroom.id}/rates`, {
    effectiveFrom: "2026-10-01",
    unitPriceVnd: "500000",
    version: 0,
  });
  const session = await write(`/classes/${classroom.id}/sessions`, {
    date: "2026-10-02",
    startTime: "18:00:00",
    endTime: "19:00:00",
    kind: "regular",
  });
  await write(
    `/classes/${classroom.id}/sessions/${session.id}`,
    { status: "held", version: 1 },
    "PUT",
  );
  await write(
    `/classes/${classroom.id}/sessions/${session.id}/attendance/${student.id}`,
    { status: "present", version: 0 },
    "PUT",
  );
  await expect
    .poll(async () => {
      const report = await (
        await page.request.get(
          `/api/billing/classes/${classroom.id}/payments?month=2026-10`,
        )
      ).json();
      return report.status;
    })
    .toBe("ready");

  const calls: string[] = [];
  const path = `/api/reporting/classes/${classroom.id}/students/${student.id}/months/2026-10`;
  await page.route(`**${path}/exports`, (route) => {
    calls.push(`${route.request().method()} exports`);
    return route.fulfill({
      json: [
        {
          id: "old",
          state: "ready",
          createdAt: "2026-10-03T00:00:00Z",
          byteLength: 9,
          sha256: null,
          draftVersion: 1,
          sourceStamp: "x",
          warnings: [],
          freshness: { state: "outdated", changes: [] },
        },
        {
          id: "fresh",
          state: "ready",
          createdAt: "2026-10-04T00:00:00Z",
          byteLength: 9,
          sha256: null,
          draftVersion: 1,
          sourceStamp: "y",
          warnings: [],
          freshness: { state: "current", changes: [] },
        },
      ],
    });
  });
  await page.route(`**${path}/exports/*/download-link`, (route) => {
    calls.push(`link ${route.request().url().split("/exports/")[1]}`);
    return route.fulfill({ json: { url: "/stub-report.pdf", imageUrl: "/stub-report.png" } });
  });
  await page.route("**/stub-report.pdf", (route) =>
    route.fulfill({ contentType: "application/pdf", body: "%PDF-1.4 stub" }),
  );
  await page.route("**/stub-report.png", (route) =>
    route.fulfill({ contentType: "image/png", body: "png stub" }),
  );

  await page.evaluate(() => (window.location.hash = "#/billing"));
  await page.reload();
  await page.getByRole("combobox", { name: /^Lớp/ }).selectOption(classroom.id);
  await pickMonth(page, "Tháng", "2026-10");
  const card = page.getByRole("listitem").filter({ hasText: studentName });
  // Download: the current export is chosen, the outdated one is skipped.
  const download = page.waitForEvent("download");
  // Download, Zalo and preview sit in the row's "⋯" menu; the row itself has one button, Thu tiền.
  await card.locator(`summary[aria-label="Thêm cho ${studentName}"]`).click();
  await card.getByRole("button", { name: "Tải báo cáo PDF" }).click();
  expect((await download).suggestedFilename()).toBe(
    `bao-cao-2026-10-${studentName.replace(/\s+/g, "-")}.pdf`,
  );
  await expect(card.getByRole("status")).toContainText("Đã tải PDF về máy");
  expect(calls).toContain("link fresh/download-link");
  expect(calls.some((c) => c.includes("old"))).toBe(false);

  // Zalo: the picture of page 1 is downloaded first (parents read an image in the chat), and no tab opens while it is being made (it used to sit on about:blank).
  // Then a real link opens the chat of the parent's phone number. Routed on the context: the new tab is not the page.
  await page
    .context()
    .route("https://zalo.me/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "zalo" }),
    );
  let early = false;
  const onEarly = () => (early = true);
  page.on("popup", onEarly);
  const zaloDownload = page.waitForEvent("download");
  // Gửi Zalo sits on the row, next to Thu tiền (round 4).
  await card.getByRole("button", { name: `Gửi Zalo cho phụ huynh ${studentName}` }).click();
  expect((await zaloDownload).suggestedFilename()).toBe(
    `bao-cao-2026-10-${studentName.replace(/\s+/g, "-")}.png`,
  );
  await expect(card.getByRole("status")).toContainText("Mở Zalo của phụ huynh rồi gửi ảnh vừa tải");
  page.off("popup", onEarly);
  expect(early).toBe(false);
  const open = card.getByRole("link", { name: "Mở Zalo của phụ huynh" });
  await expect(open).toHaveAttribute("href", "https://zalo.me/0901234567");
  const zaloTab = page.waitForEvent("popup");
  await open.click();
  await expect.poll(async () => (await zaloTab).url()).toBe("https://zalo.me/0901234567");

  // The report lives on the monthly report screen, reached from the row's menu.
  await card.locator(`summary[aria-label="Thêm cho ${studentName}"]`).click();
  await expect(
    card.getByRole("link", { name: "Xem báo cáo tháng" }),
  ).toHaveAttribute(
    "href",
    new RegExp(`reportStudent=${student.id}&reportMonth=2026-10`),
  );
});
