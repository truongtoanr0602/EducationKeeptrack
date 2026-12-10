import { test, expect } from "@playwright/test";

const vietnamToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

test("teacher calls off today's session from Hôm nay with a reason, gets the parent message, then restores it", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill(process.env.DEMO_EMAIL!);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(process.env.DEMO_PASSWORD!);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Hôm nay" })).toBeVisible();

  async function write(path: string, data: unknown) {
    const csrf = await (await page.request.get("/api/auth/csrf")).json();
    const response = await page.request.post(`/api${path}`, { data, headers: { "X-CSRF-TOKEN": csrf.token } });
    expect(response.ok()).toBeTruthy();
    return response.json();
  }
  const name = `Nghỉ ${Date.now()}`;
  const classroom = await write("/classes", { name, subject: "Toán" });
  const student = await write("/students", { name: "An nghỉ" });
  await write(`/classes/${classroom.id}/enrollments`, { studentId: student.id, startDate: "2020-01-01" });
  await write(`/classes/${classroom.id}/sessions`, {
    date: vietnamToday(),
    startTime: "23:00:00",
    endTime: "23:30:00",
    kind: "regular",
  });

  await page.reload();
  const card = page.getByRole("list", { name: "Buổi học trong ngày" }).getByRole("listitem").filter({ hasText: name }).first();
  await card.getByLabel(`Thêm cho buổi ${name}`).click();
  await card.getByRole("button", { name: "Cho nghỉ buổi này" }).click();

  const dialog = page.getByRole("dialog", { name: "Cho nghỉ buổi học" });
  await expect(dialog).toContainText("Buổi nghỉ không tính học phí cho cả lớp.");
  // The server requires a reason; the dialog says so before asking it.
  await dialog.getByRole("button", { name: "Cho nghỉ buổi này" }).click();
  await expect(dialog.getByRole("alert")).toContainText("lý do");
  await dialog.getByRole("button", { name: "Nghỉ lễ" }).click();
  await dialog.getByRole("button", { name: "Cho nghỉ buổi này" }).click();

  const done = page.getByRole("dialog", { name: "Đã cho nghỉ buổi học" });
  await expect(done).toContainText(`Lớp ${name} nghỉ buổi 23:00`);
  await expect(done).toContainText("vì nghỉ lễ");
  await expect(done.getByRole("link", { name: "Chép tin nhắn và mở Zalo" })).toBeVisible();
  await expect(done.getByRole("link", { name: "Xếp buổi học bù" })).toHaveAttribute("href", /session=/);
  await done.getByRole("button", { name: "Xong" }).first().click();

  await expect(card).toContainText("Nghỉ: Nghỉ lễ");
  await card.getByLabel(`Thêm cho buổi ${name}`).click();
  await card.getByRole("button", { name: "Khôi phục buổi học" }).click();
  await expect(card).not.toContainText("Nghỉ: Nghỉ lễ");
  await expect(card).toContainText("Dự kiến");
});
