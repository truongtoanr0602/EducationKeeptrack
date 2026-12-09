import { test, expect, type Page } from "@playwright/test";
import { pickMonth } from "./helpers";

// Hóa đơn: tick several students and record each as paid in full. Receipts in one class go one after another
// because each moves the class ledger's version; a lost answer stops the run and "Thử lại" writes nothing twice.

const month = "2026-10";

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();
}

async function write(page: Page, path: string, data: unknown, method = "POST") {
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const response = await page.request.fetch(`/api${path}`, {
    method,
    data,
    headers: { "X-CSRF-TOKEN": csrf.token },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

// A class whose students each owe 300.000 for one held session in October.
async function classWithDebts(page: Page, name: string, students: string[]) {
  const classroom = await write(page, "/classes", { name, subject: "Toán" });
  const ids: string[] = [];
  for (const student of students) {
    const s = await write(page, "/students", { name: student });
    await write(page, `/classes/${classroom.id}/enrollments`, {
      studentId: s.id,
      startDate: "2026-10-01",
    });
    ids.push(s.id);
  }
  await write(page, `/billing/classes/${classroom.id}/rates`, {
    effectiveFrom: "2026-10-01",
    unitPriceVnd: "300000",
    version: 0,
  });
  const session = await write(page, `/classes/${classroom.id}/sessions`, {
    date: "2026-10-02",
    startTime: "18:00:00",
    endTime: "19:00:00",
    kind: "regular",
  });
  await write(
    page,
    `/classes/${classroom.id}/sessions/${session.id}`,
    { status: "held", version: 1 },
    "PUT",
  );
  for (const id of ids)
    await write(
      page,
      `/classes/${classroom.id}/sessions/${session.id}/attendance/${id}`,
      { status: "present", version: 0 },
      "PUT",
    );
  await expect
    .poll(async () => (await report(page, classroom.id)).status)
    .toBe("ready");
  return { id: classroom.id as string, students: ids };
}

async function report(page: Page, classId: string) {
  return (
    await page.request.get(
      `/api/billing/classes/${classId}/payments?month=${month}`,
    )
  ).json();
}

// The list is paged and the test account has many debtors: each class is filtered to find its students. Ticks
// are kept while the class filter changes.
async function pick(page: Page, classId: string, names: string[]) {
  await page.getByRole("combobox", { name: /^Lớp/ }).selectOption(classId);
  // The tick boxes show after "Chọn nhiều"; the mode (and the ticks) survive a change of class.
  const mode = page.getByRole("button", { name: /^(Chọn nhiều|Xong chọn)$/ });
  if ((await mode.textContent()) === "Chọn nhiều") await mode.click();
  for (const name of names)
    await page
      .getByRole("checkbox", { name: new RegExp(`^Chọn ${name}`) })
      .check();
}

async function openBilling(page: Page) {
  await page.evaluate(() => (window.location.hash = "#/billing"));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Học phí", exact: true })).toBeVisible();
  await pickMonth(page, "Tháng", month);
}

test("three students in two classes are recorded as paid in full in one go", async ({
  page,
}) => {
  await signIn(page);
  const stamp = Date.now();
  const a = await classWithDebts(page, `Hàng loạt A ${stamp}`, [
    `An ${stamp}`,
    `Bình ${stamp}`,
  ]);
  const b = await classWithDebts(page, `Hàng loạt B ${stamp}`, [
    `Chi ${stamp}`,
  ]);
  await openBilling(page);
  await pick(page, a.id, [`An ${stamp}`, `Bình ${stamp}`]);
  await pick(page, b.id, [`Chi ${stamp}`]);
  const bar = page.getByRole("group", { name: "Học sinh đã chọn" });
  await expect(bar).toContainText("Đã chọn 3");
  await expect(bar).toContainText("900.000");

  await bar.getByRole("button", { name: "Ghi nhận đã thu đủ (3)" }).click();
  const dialog = page.getByRole("dialog", { name: /^Ghi nhận đã thu đủ/ });
  await dialog.getByLabel("Ngày nhận tiền").fill("2026-10-20");
  await dialog.getByRole("button", { name: "Ghi nhận 3 khoản thu" }).click();
  await expect(dialog.getByRole("status")).toContainText("Đã ghi nhận 3/3");
  await dialog.getByRole("button", { name: "Xong" }).click();
  await expect(dialog).toHaveCount(0);

  for (const c of [a, b]) {
    const r = await report(page, c.id);
    for (const s of r.students) {
      expect(s.totalDebtVnd).toBe("0");
      expect(s.receipts).toHaveLength(1);
      expect(s.receipts[0].receivedOn).toBe("2026-10-20");
    }
  }
  await expect(bar).toHaveCount(0);
});

test("a lost answer stops the run, and 'Thử lại' finishes it without a second receipt", async ({
  page,
}) => {
  await signIn(page);
  const stamp = Date.now();
  const c = await classWithDebts(page, `Mất phản hồi ${stamp}`, [
    `Dung ${stamp}`,
    `Em ${stamp}`,
  ]);
  await openBilling(page);
  await pick(page, c.id, [`Dung ${stamp}`, `Em ${stamp}`]);

  // The second receipt reaches the server, but its answer is lost on the way back.
  let posts = 0;
  await page.route(`**/api/billing/classes/${c.id}/payments`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    posts++;
    if (posts !== 2) return route.continue();
    await route.fetch();
    await route.abort("failed");
  });

  await page
    .getByRole("group", { name: "Học sinh đã chọn" })
    .getByRole("button", { name: /^Ghi nhận đã thu đủ/ })
    .click();
  const dialog = page.getByRole("dialog", { name: /^Ghi nhận đã thu đủ/ });
  await dialog.getByRole("button", { name: "Ghi nhận 2 khoản thu" }).click();
  await expect(dialog.getByRole("alert")).toContainText("chưa rõ kết quả");
  // The popup cannot be closed while the result is unknown.
  await expect(dialog.getByRole("button", { name: "Đóng" })).toHaveCount(0);

  await dialog.getByRole("button", { name: "Thử lại" }).click();
  await expect(dialog.getByRole("status")).toContainText("Đã ghi nhận 2/2");
  const r = await report(page, c.id);
  for (const s of r.students) {
    expect(s.totalDebtVnd).toBe("0");
    expect(s.receipts).toHaveLength(1);
  }
});
