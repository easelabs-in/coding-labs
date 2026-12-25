import { test, expect, type Page } from "@playwright/test";
// Requests handled around a service worker can skip page.route.
test.use({ serviceWorkers: "block" });
// demo.spec edits as the same student, so never claim that draft here.
test.beforeEach(({ page }) =>
  page.route("**/api/draft?*", (route) => route.abort()),
);

const rows = ["  *", " * *", "* * *", " * *", "  *"];
const pattern = rows.join("\n") + "\n";

// Serve a pattern problem, because the demo assignments only print one line.
async function open(page: Page, long = false) {
  if (long)
    await page.route("**/api/lab?id=reverse", async (route) => {
      const response = await route.fetch();
      const lab = await response.json();
      lab.problem.tests[0] = {
        ...lab.problem.tests[0],
        input: "3",
        expected: pattern,
      };
      await route.fulfill({ response, json: lab });
    });
  await page.goto("http://acme.localhost:8789");
  await page.getByLabel("Email").fill("student@example.test");
  await page.getByLabel("Password").fill("acme-demo-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
}
async function run(page: Page, code: string) {
  await page.getByRole("textbox", { name: "Python" }).fill(code);
  await page.getByRole("button", { name: "Run sample" }).click();
}
const message = (page: Page) => page.getByRole("status");
const slow = { timeout: 20000 };

// The page keeps refreshing, so a request can still be open when a test ends.
test.afterEach(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" }));

test("samples show real lines and mark the ones that differ", async ({
  page,
}) => {
  test.setTimeout(90000);
  await open(page, true);
  const example = page.locator(".example");
  await expect(example.locator("samp").last()).toHaveText(rows.join("\n"), {
    useInnerText: true,
  });
  await expect(page.locator(".test").first()).not.toContainText("\\n");

  await run(page, `input()\nprint(${JSON.stringify(rows.join("\n"))})`);
  await expect(message(page)).toHaveText("It matches.", slow);
  await expect(page.locator(".wrong")).toHaveCount(0);

  const wrong = [...rows];
  wrong[1] = " # #";
  wrong[3] = " #";
  await run(page, `input()\nprint(${JSON.stringify(wrong.join("\n"))})`);
  await expect(message(page)).toHaveText(
    "Not quite. Check lines 2 and 4.",
    slow,
  );
  // Each wrong line is marked on both sides.
  await expect(page.locator(".wrong")).toHaveCount(4);

  await run(
    page,
    `input()\nprint(${JSON.stringify(rows.join("\n").trimStart())})`,
  );
  await expect(message(page)).toHaveText(
    "Almost. Check the spaces on line 1.",
    slow,
  );

  await run(page, `input()\nprint(${JSON.stringify(rows[0])})`);
  await expect(message(page)).toHaveText(
    "Not quite. Check lines 2, 3, 4 and 1 more.",
    slow,
  );
});

test("a missing last line break is explained", async ({ page }) => {
  await open(page);
  await run(page, "print(input()[::-1], end='')");
  await expect(message(page)).toHaveText(
    "Looks right, but add a new line at the end.",
    slow,
  );
  await run(page, "input()");
  await expect(message(page)).toHaveText("Your program printed nothing.", slow);
});

test("errors name the student's line without Python internals", async ({
  page,
}) => {
  test.setTimeout(90000);
  await open(page);
  const problem = page.locator(".run-problem");

  await run(page, "print('before', end='')\nprint(nme)");
  await expect(problem).toContainText("Error on line 2", slow);
  await expect(problem).toContainText("NameError: name 'nme' is not defined");
  await expect(problem).not.toContainText("_pyodide");
  await expect(page.getByLabel("Output", { exact: true })).toHaveText("before");
  await expect(message(page)).toHaveCount(0);

  await run(page, "x = 1\nprint('a'");
  await expect(problem).toContainText("Error on line 2", slow);
  await expect(problem).toContainText("SyntaxError");

  await run(page, "raise ValueError('one\\ntwo')");
  await expect(problem).toContainText("ValueError: one\ntwo", slow);

  await run(page, "import sys\nprint(input()[::-1])\nsys.exit()");
  await expect(message(page)).toHaveText("It matches.", slow);
  await expect(problem).toHaveCount(0);
});

test("a loop that never stops printing is stopped, even if it hides errors", async ({
  page,
}) => {
  await open(page);
  await run(
    page,
    "while True:\n    try:\n        print('x')\n    except BaseException:\n        pass",
  );
  const problem = page.locator(".run-problem");
  await expect(problem).toContainText(
    "Your program printed too much, so we stopped it.",
    slow,
  );
  await expect(problem).toContainText("Check that your loop ends.");
  // The message stays next to the buttons, above the long output.
  await expect(problem).toBeInViewport();
  await expect(page.getByRole("button", { name: "Run sample" })).toBeVisible();
});
