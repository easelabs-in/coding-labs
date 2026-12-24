import { test, expect, request, type Page } from "@playwright/test";

// Each batch belongs to one test, so tests can run in parallel.
const site = "http://north.localhost:8789";
const password = "north-demo-2026";
const source = "print(input()[::-1].lower())"; // Passes the 3-mark sample only.
const later = () => Date.now() + 600_000;

async function actor(email: string) {
  const api = await request.newContext({
    baseURL: site,
    extraHTTPHeaders: { Origin: site },
  });
  const signedIn = await api.post("/api/auth/sign-in/email", {
    data: { email: email + "@example.test", password },
  });
  expect(signedIn.ok()).toBe(true);
  return {
    post: async (data: Record<string, unknown>) =>
      (await api.post("/api/lab", { data })).status(),
    lab: async () => (await api.get("/api/lab")).json(),
  };
}

async function batch(name: string) {
  return {
    faculty: await actor("faculty-" + name),
    student: await actor("student-" + name),
  };
}

// Before release the student API carries no marks, verdicts or review flags.
function expectNoMarks(lab: any) {
  expect(lab.submission.result).toBeNull();
  expect(lab.submission.state).not.toBe("released");
  expect(lab.assignments[0].state).not.toBe("released");
  expect(lab.assignments[0].review).toBe(false);
  expect(Object.keys(lab.submission).sort()).toEqual([
    "received",
    "result",
    "source",
    "state",
  ]);
  expect(JSON.stringify(lab)).not.toMatch(/verdicts|"score"|sbaL/);
}

test("manual and after-deadline rules share marks only after their trigger", async () => {
  const { faculty, student } = await batch("b");
  const deadline = Date.now() + 6000;
  expect(
    await faculty.post({ action: "publish", deadline, release: "later" }),
  ).toBe(400);
  expect(
    await student.post({ action: "publish", deadline, release: "immediate" }),
  ).toBe(409);
  expect(
    await faculty.post({ action: "publish", deadline, release: "deadline" }),
  ).toBe(200);
  expect(await student.post({ action: "submit", source })).toBe(201);
  expectNoMarks(await student.lab());
  expect(await faculty.post({ action: "retry" })).toBe(200);
  expectNoMarks(await student.lab());
  expect(await faculty.post({ action: "release" })).toBe(409);
  expectNoMarks(await student.lab());

  await expect
    .poll(async () => (await student.lab()).submission.state, {
      timeout: 15000,
    })
    .toBe("released");
  expect(Date.now()).toBeGreaterThanOrEqual(deadline);
  const lab = await student.lab();
  expect(lab.assignments[0].state).toBe("released");
  expect(lab.submission.result.score).toBe(3);
  // Changing a score stays possible when marks share themselves.
  expect(
    await faculty.post({ action: "override", score: 4, reason: "Close." }),
  ).toBe(200);
  expect((await student.lab()).submission.result.score).toBe(4);

  // A batch with no rule chosen keeps manual sharing, even after its deadline.
  const manual = await batch("c");
  const soon = Date.now() + 4000;
  expect(await manual.faculty.post({ action: "publish", deadline: soon })).toBe(
    200,
  );
  expect((await manual.faculty.lab()).release).toBe("manual");
  expect(await manual.student.post({ action: "submit", source })).toBe(201);
  expect(await manual.faculty.post({ action: "retry" })).toBe(200);
  await new Promise((done) => setTimeout(done, soon - Date.now() + 500));
  expectNoMarks(await manual.student.lab());
  expect(await manual.faculty.post({ action: "release" })).toBe(200);
  expect((await manual.student.lab()).submission.result.score).toBe(3);
});

test("right away shares after grading; skipped tests cap changed scores", async () => {
  const { faculty, student } = await batch("d");
  expect(
    await faculty.post({
      action: "publish",
      deadline: later(),
      release: "immediate",
    }),
  ).toBe(200);
  expect(await student.post({ action: "submit", source })).toBe(201);
  expectNoMarks(await student.lab());
  expect(await faculty.post({ action: "retry" })).toBe(200);
  expect((await student.lab()).submission.result.score).toBe(3);
  expect(
    await faculty.post({ action: "override", score: 8, reason: "Good idea." }),
  ).toBe(200);

  // Students and faculty of another batch cannot touch this assignment.
  for (const action of ["skip", "override", "release"])
    expect(
      await student.post({ action, test: 1, score: 10, reason: "Mine" }),
    ).toBe(403);
  const other = await actor("faculty-f");
  expect(await other.post({ action: "skip", test: 1 })).toBe(409);
  expect((await student.lab()).problem.maximum).toBe(10);

  expect(await faculty.post({ action: "skip", test: 2 })).toBe(400);
  expect(await faculty.post({ action: "skip", test: 1 })).toBe(200);
  expect(await faculty.post({ action: "skip", test: 1 })).toBe(409);

  const seen = await student.lab();
  expect(seen.problem).toMatchObject({ maximum: 3, published: 10 });
  expect(seen.problem.tests[1]).toEqual({
    hidden: true,
    marks: 7,
    skipped: true,
  });
  expect(seen.submission.result).toMatchObject({
    score: 3,
    original: 3,
    override: 8,
    reason: "Good idea.",
  });
  expect(seen.submission.review).toBeUndefined();

  const flagged = await faculty.lab();
  expect(flagged.submission).toMatchObject({ review: true, canChange: true });
  expect(flagged.assignments[0].review).toBe(true);
  expect(
    await faculty.post({ action: "override", score: 4, reason: "Too high." }),
  ).toBe(400);
  expect(
    await faculty.post({ action: "override", score: 2, reason: "Checked." }),
  ).toBe(200);
  expect((await faculty.lab()).submission.review).toBe(false);
  expect((await student.lab()).submission.result.score).toBe(2);
});

test("a skip before release stays private and every test can be skipped", async ({
  page,
}) => {
  const { faculty, student } = await batch("e");
  expect(await faculty.post({ action: "publish", deadline: later() })).toBe(
    200,
  );
  expect(await student.post({ action: "submit", source })).toBe(201);
  expect(await faculty.post({ action: "retry" })).toBe(200);
  expect(
    await faculty.post({ action: "override", score: 9, reason: "Nearly." }),
  ).toBe(200);

  await signIn(page, "faculty-e");
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Skip this test" }).last().click();
  await expect(page.getByText("Skipped", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Your score of 9 is now capped at 3", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText("3/3 · 100%")).toBeVisible();
  expectNoMarks(await student.lab());

  await page.getByRole("button", { name: "Skip this test" }).click();
  await expect(
    page.getByText("Every test is skipped", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "No marks to count" }),
  ).toBeVisible();
  await expect(page.getByRole("navigation")).toContainText("Double-check");
  expectNoMarks(await student.lab());

  await page.getByRole("button", { name: "Share marks now" }).click();
  await expect(page.getByText("Marks are out", { exact: true })).toBeVisible();
  const seen = await student.lab();
  expect(seen.problem.maximum).toBe(0);
  expect(seen.submission.result).toMatchObject({
    score: 0,
    original: 3,
    override: 9,
    reason: "Nearly.",
  });

  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, "student-e");
  await expect(
    page.getByRole("heading", { name: "No marks to count" }),
  ).toBeVisible();
  await expect(page.locator(".assignment-detail")).not.toContainText("%");
  await expect(
    page.getByText("This test had a problem, so it doesn't count.").first(),
  ).toBeVisible();
  await expect(page.getByText("Double-check")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Skip this test" }),
  ).toHaveCount(0);
});

async function signIn(page: Page, name: string) {
  await page.goto(site);
  await page.getByLabel("Email").fill(name + "@example.test");
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}
