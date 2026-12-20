import { test, expect } from "@playwright/test";

test("ACME opens with three independent assignments", async ({ page }) => {
  await page.goto("http://acme.localhost:8789");
  await expect(
    page.getByRole("heading", { name: "ACME", exact: true }),
  ).toBeVisible();
  const byline = page.getByRole("link", { name: "EaseLabs" });
  await expect(byline).toHaveAttribute(
    "href",
    "https://easelabs.in/?utm_source=coding-labs&utm_medium=referral",
  );
  await expect(byline).toHaveCSS("text-decoration-line", "underline");
  const banner = page.getByAltText("Coding Labs by EaseLabs");
  const mark = page.locator("h1 img");
  await expect(mark).toBeVisible();
  await expect
    .poll(() => mark.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  await expect(banner).toHaveCount(0);
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.getByLabel("Email").fill("student@example.test");
  await page.getByLabel("Password").fill("acme-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  const nav = page.getByRole("navigation", { name: "Assignments" });
  await expect(nav.getByRole("button")).toHaveCount(3);
  await expect(banner).toHaveCount(0);
  await expect(mark).toBeVisible();
  await expect(byline).toBeVisible();
  await expect(mark).toHaveCSS("filter", "invert(1)");
  await page.getByRole("textbox", { name: "Python" }).fill("print(123)");
  await nav.getByText("Square an integer").click();
  await expect(page.getByText(/Your submission is safe/)).toBeVisible();
  await nav.getByText("Count words").click();
  await expect(page.getByText("10/10 · 100%")).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Switch to light theme" }),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Python" })).toHaveValue(
    "print(123)",
  );
});

test("faculty can switch assignments from the sidebar", async ({ page }) => {
  await page.goto("http://acme.localhost:8789");
  await page.getByLabel("Email").fill("faculty@example.test");
  await page.getByLabel("Password").fill("acme-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(
    page.getByRole("heading", { name: "Assignment board" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "List view" }).click();
  const sidebar = page.getByRole("navigation", { name: "Assignments" });
  await sidebar
    .getByRole("button", { name: /Square an integer.*Grading paused/ })
    .click();
  await expect(
    page.getByRole("button", { name: "Retry grading" }),
  ).toBeVisible();
  await sidebar
    .getByRole("button", { name: /Count words.*Result released/ })
    .click();
  await expect(page.getByText("10/10 · 100%")).toBeVisible();
  await page.getByRole("button", { name: "Board view" }).click();
  await expect(
    page.getByRole("heading", { name: "Needs grading 1" }),
  ).toBeVisible();
  await page
    .locator(".assignment-board")
    .getByRole("button", { name: /Square an integer.*Grading paused/ })
    .click();
  await expect(
    page.getByRole("button", { name: "Retry grading" }),
  ).toBeVisible();
});
