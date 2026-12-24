import { test, expect } from "@playwright/test";
// Requests handled around a service worker can skip page.route.
test.use({ serviceWorkers: "block" });
test("only the selected college can authenticate its student", async ({
  page,
  context,
}) => {
  const north = "http://north.localhost:8789",
    south = "http://south.localhost:8789";
  // The lab walkthrough edits as the same student, so never claim that draft here.
  await page.route("**/api/draft?*", (route) => route.abort());
  await page.goto(north);
  await expect(page.getByRole("heading")).toHaveText("North College");
  async function login(password: string) {
    await page.getByLabel("Email").fill("student@example.test");
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
  }
  await login("north-demo-2026");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  const cookies = await context.cookies(north);
  expect(cookies.length).toBeGreaterThan(0);
  await context.addCookies(
    cookies.map((cookie) => ({ ...cookie, domain: "south.localhost" })),
  );
  await page.goto(south);
  await expect(page.getByRole("heading")).toHaveText("South College");
  expect(await page.evaluate(async () => (await fetch("/api/me")).status)).toBe(
    401,
  );
  await login("north-demo-2026");
  await expect(page.getByRole("alert")).toBeVisible();
  await login("south-demo-2026");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByLabel("Email")).toBeVisible();
  await page.goto(north);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});
test("unknown colleges are rejected", async ({ page }) => {
  expect(
    (await page.goto("http://unknown.localhost:8789/api/me"))?.status(),
  ).toBe(404);
});
