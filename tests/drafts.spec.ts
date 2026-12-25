import { test, expect, type Page } from "@playwright/test";

const acme = "http://acme.localhost:8789";
const north = "http://north.localhost:8789";

async function signIn(page: Page, user: string, site = acme) {
  const password = site === acme ? "acme-demo-2026" : "north-demo-2026";
  const response = await page.request.post(site + "/api/auth/sign-in/email", {
    headers: { Origin: site },
    data: { email: user + "@example.test", password },
  });
  expect(response.status()).toBe(200);
}
async function open(page: Page, user: string) {
  await signIn(page, user);
  await page.goto(acme);
  const editor = page.getByRole("textbox", { name: "Python" });
  await expect(editor).toBeVisible();
  return editor;
}
const post = (page: Page, path: string, data: object, site = acme) =>
  page.request.post(site + path, { headers: { Origin: site }, data });
const write = (page: Page, data: object) => post(page, "/api/draft", data);
const stored = async (page: Page, site = acme) =>
  (await (await page.request.get(site + "/api/draft")).json()).draft;
const status = (page: Page) => page.locator(".draft-status");

test("keeps editing and practice working offline, then syncs", async ({
  page,
  context,
}) => {
  test.setTimeout(60000);
  const editor = await open(page, "offline-student");
  // Hold the reply to see what the page claims before the server confirms.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/draft?*", async (route) => {
    if (route.request().postDataJSON().source !== undefined) await held;
    await route.continue();
  });
  await editor.fill("print('online')");
  await expect(status(page)).toHaveText("Syncing");
  release();
  await expect(status(page)).toHaveText("Synced");
  await page.unroute("**/api/draft?*");
  expect((await stored(page)).saved).toBeGreaterThan(0);

  // Python is available offline once the service worker controls the page.
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await editor.fill("print(input()[::-1])");
  await expect(status(page)).toHaveText("Device only");
  await expect(
    page.getByRole("button", { name: "Submit final answer" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Run sample" }).click();
  await expect(page.locator("pre")).toHaveText("cba", { timeout: 20000 });
  expect((await stored(page)).source).toBe("print('online')");

  await context.setOffline(false);
  await expect(status(page)).toHaveText("Synced");
  expect((await stored(page)).source).toBe("print(input()[::-1])");
});

test("another browser takes over without losing the old text", async ({
  page,
  context,
  browser,
}) => {
  test.setTimeout(60000);
  let first = await open(page, "takeover-student");
  await first.fill("print('first')");
  await expect(status(page)).toHaveText("Synced");

  // A duplicated tab copies this tab's storage and is still a separate editor.
  const [duplicate] = await Promise.all([
    context.waitForEvent("page"),
    page.evaluate(() => void window.open(location.href)),
  ]);
  await expect(
    duplicate.getByRole("textbox", { name: "Python" }),
  ).not.toBeEditable();
  await duplicate.close();
  for (let refresh = 0; refresh < 3; refresh++) {
    await page.reload();
    await expect(status(page)).toHaveText("Synced");
    await expect(first).toBeEditable();
  }

  // Closing the tab and opening the assignment again needs no takeover.
  await page.close();
  page = await context.newPage();
  first = await open(page, "takeover-student");
  await expect(status(page)).toHaveText("Synced");
  await expect(first).toBeEditable();

  const other = await browser.newPage();
  const second = await open(other, "takeover-student");
  await expect(second).toHaveValue("print('first')");
  await expect(second).not.toBeEditable();

  await context.setOffline(true);
  await first.fill("print('typed offline')");
  await other.getByRole("button", { name: "Code here instead" }).click();
  await expect(second).toBeEditable();
  await second.fill("print('second')");
  await expect(status(other)).toHaveText("Synced");

  await context.setOffline(false);
  await expect(page.getByText(/You're live on another device/)).toBeVisible();
  await expect(first).not.toBeEditable();
  await expect(first).toHaveValue("print('typed offline')");
  await expect(status(page)).toHaveText("Device only");
  await expect(
    page.getByRole("button", { name: "Submit final answer" }),
  ).toBeDisabled();
  expect((await stored(page)).source).toBe("print('second')");

  // Taking back shows the newer work and keeps the old text, even after a refresh.
  await page.getByRole("button", { name: "Code here instead" }).click();
  await expect(first).toHaveValue("print('second')");
  await expect(first).toBeEditable();
  const kept = page.getByLabel("Text kept on this device");
  await expect(kept).toHaveValue("print('typed offline')");
  await page.reload();
  await expect(kept).toHaveValue("print('typed offline')");
  expect((await stored(page)).source).toBe("print('second')");
  await other.close();
});

test("rejects stale writes and hides drafts from faculty", async ({
  page,
  browser,
}) => {
  await signIn(page, "stale-student");
  expect((await write(page, { editor: "a" })).status()).toBe(200);
  const old = { editor: "a", source: "print('old')", revision: 0 };
  expect((await write(page, old)).status()).toBe(200);
  await write(page, { editor: "b", takeover: true });
  const newer = { editor: "b", source: "print('newer')", revision: 1 };
  expect((await write(page, newer)).status()).toBe(200);
  // The previous editor, an outdated revision, then a harmless repeat.
  for (const revision of [1, 2])
    expect((await write(page, { ...old, revision })).status()).toBe(409);
  expect(
    (await write(page, { ...newer, source: "late", revision: 1 })).status(),
  ).toBe(409);
  expect((await write(page, newer)).status()).toBe(200);
  expect(await stored(page)).toMatchObject({
    source: "print('newer')",
    revision: 2,
    editor: "b",
  });
  for (const editor of ["a", undefined])
    expect(
      (
        await post(page, "/api/lab", {
          action: "submit",
          source: "print('old')",
          editor,
        })
      ).status(),
    ).toBe(409);

  const faculty = await browser.newPage();
  await signIn(faculty, "stale-faculty");
  expect((await faculty.request.get(acme + "/api/draft")).status()).toBe(403);
  expect((await write(faculty, { editor: "f", takeover: true })).status()).toBe(
    403,
  );
  const lab = await (await faculty.request.get(acme + "/api/lab")).text();
  expect(lab).not.toContain("newer");
  await faculty.close();
});

test("rejects draft writes after submission", async ({ page }) => {
  const editor = await open(page, "submitted-student");
  await editor.fill("print('final')");
  await expect(status(page)).toHaveText("Synced");
  const draft = await stored(page);
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Submit final answer" }).click();
  await expect(page.getByText("Submission received")).toBeVisible();

  const late = {
    editor: draft.editor,
    source: "print('late')",
    revision: draft.revision,
  };
  expect((await write(page, late)).status()).toBe(409);
  expect(
    (await write(page, { editor: "another", takeover: true })).status(),
  ).toBe(409);
  expect(await stored(page)).toEqual(draft);
});

test("rejects draft writes after the deadline", async ({ page, browser }) => {
  const faculty = await browser.newPage();
  await signIn(faculty, "deadline-faculty");
  await signIn(page, "deadline-student");
  const deadline = Date.now() + 4000;
  expect(
    (await post(faculty, "/api/lab", { action: "publish", deadline })).status(),
  ).toBe(200);
  await page.goto(acme);
  const editor = page.getByRole("textbox", { name: "Python" });
  await editor.fill("print('in time')");
  await expect(status(page)).toHaveText("Synced");
  const draft = await stored(page);
  await expect
    .poll(() => Date.now(), { timeout: 10000 })
    .toBeGreaterThan(deadline + 250);
  const late = {
    editor: draft.editor,
    source: "print('late')",
    revision: draft.revision,
  };
  expect((await write(page, late)).status()).toBe(409);
  expect(await stored(page)).toEqual(draft);
  await page.reload();
  await expect(page.getByText("Submission closed.")).toBeVisible();
  await expect(page.getByLabel("Text kept on this device")).toHaveValue(
    "print('in time')",
  );
  await faculty.close();
});

test("a student cannot read another college's draft", async ({
  page,
  context,
  browser,
}) => {
  await signIn(page, "isolation-student");
  await write(page, { editor: "a" });
  const secret = { editor: "a", source: "print('acme only')", revision: 0 };
  expect((await write(page, secret)).status()).toBe(200);

  const cookies = await context.cookies(acme);
  await context.addCookies(
    cookies.map((cookie) => ({ ...cookie, domain: "north.localhost" })),
  );
  expect((await page.request.get(north + "/api/draft")).status()).toBe(401);

  // North has a student with the same id, batch and assignment.
  const other = await browser.newPage();
  await signIn(other, "isolation-student", north);
  expect(await stored(other, north)).toBeNull();
  await other.close();
});
