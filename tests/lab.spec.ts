import { test, expect, type Page } from "@playwright/test";
const north = "http://north.localhost:8789";
async function login(page: Page, role: string, site = north) {
  await page.goto(site);
  await page.getByLabel("Email").fill(role + "@example.test");
  await page
    .getByLabel("Password")
    .fill(site === north ? "north-demo-2026" : "south-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}
async function post(page: Page, body: Record<string, unknown>) {
  return page.evaluate(
    async (data) =>
      (
        await fetch("/api/lab", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        })
      ).status,
    body,
  );
}
test("publish, practice, submit once, recover grading and release feedback", async ({
  page,
  browser,
}) => {
  test.setTimeout(90000);
  const faculty = await browser.newPage();
  await login(faculty, "faculty");
  await expect(faculty.getByLabel("Deadline", { exact: true })).toBeVisible();
  expect(await post(faculty, { action: "publish", deadline: 1 })).toBe(400);
  await faculty
    .getByLabel("Deadline", { exact: true })
    .fill("2099-01-01T12:00");
  await faculty.getByText("Publish to Batch A").click();
  await expect(faculty.getByText("Waiting for a submission.")).toBeVisible();
  expect(
    await post(faculty, { action: "publish", deadline: Date.now() + 10000 }),
  ).toBe(409);
  await login(page, "student");
  const state = async () =>
    await (await page.request.get(north + "/api/lab")).json();
  expect((await state()).problem.tests[1]).toEqual({
    hidden: true,
    marks: 7,
    skipped: false,
  });
  expect(await post(page, { action: "release" })).toBe(403);
  const editor = page.getByRole("textbox", { name: "Python" });
  const starter = await editor.inputValue();
  await editor.fill("print(input('Name? '))");
  await page.reload();
  await expect(editor).toHaveValue("print(input('Name? '))");
  await page.getByText("Run with input").click();
  const output = page.locator("pre");
  await expect(output).toContainText("Name?", { timeout: 15000 });
  await page.getByLabel("Program input").fill("Lin");
  await page.getByText("Send input").click();
  await expect(output).toContainText("Name? Lin\nLin");
  await editor.fill(starter);
  await page.getByText("Run sample").click();
  await expect(output).toHaveText("cba", { timeout: 15000 });
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByText("Submit final answer").click();
  await expect(page.getByText("Submission received")).toBeVisible();
  const submitted = page.getByLabel("Submitted code");
  await expect(submitted).toHaveValue(starter);
  await expect(submitted).not.toBeEditable();
  await expect(page.getByText("Read-only.", { exact: false })).toBeVisible();
  await page.getByText("Run sample").click();
  await expect(page.locator("pre")).toContainText("cba", {
    timeout: 15000,
  });
  expect(await post(page, { action: "submit", source: "different" })).toBe(409);
  await faculty.reload();
  await expect(
    faculty.getByText("Grading paused.", { exact: false }),
  ).toBeVisible();
  await faculty.getByText("Retry grading").click();
  await expect(faculty.getByText("3/10 · 30%")).toBeVisible();
  expect((await state()).submission.result).toBeNull();
  expect(
    await post(faculty, { action: "override", score: 5, reason: " " }),
  ).toBe(400);
  await faculty.getByLabel("New score").fill("5");
  await faculty
    .getByLabel("Explanation")
    .fill("Partial credit for reversing the line.");
  await faculty.getByText("Change score").click();
  await expect(faculty.getByText("5/10 · 50%")).toBeVisible();
  expect((await state()).submission.result).toBeNull();
  await faculty.getByText("Share marks now").click();
  await expect(
    faculty
      .locator(".assignment-detail")
      .getByText("Marks are out", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByText("5/10 · 50%")).toBeVisible();
  await expect(page.getByText(/Partial credit/)).toBeVisible();
  expect((await state()).submission.result.verdicts).toEqual([true, false]);
  await faculty.close();
});

test("South starts empty and missing newlines fail exact matching", async ({
  page,
  browser,
}) => {
  const south = "http://south.localhost:8789";
  const faculty = await browser.newPage();
  await login(faculty, "faculty", south);
  expect(
    await post(faculty, { action: "publish", deadline: Date.now() + 600000 }),
  ).toBe(200);
  await login(page, "student", south);
  const source = "print(input()[::-1], end='')";
  const results = await Promise.all(
    [1, 2].map(() => post(page, { action: "submit", source })),
  );
  expect(results.sort()).toEqual([201, 409]);
  expect(await post(faculty, { action: "retry" })).toBe(200);
  const lab = await (await faculty.request.get(south + "/api/lab")).json();
  expect(lab.submission.result.score).toBe(0);
  expect(lab.submission.result.verdicts).toEqual([false, false]);
  await faculty.close();
});
