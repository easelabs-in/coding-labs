import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { getPlatformProxy } from "wrangler";
import { gradePending, requeue, LEASE } from "../worker/grading";
import type { Grade, GradingProvider } from "../worker/provider";

// Each test gets an empty in-memory college database. Providers and the clock
// are passed in, so the Worker has no switch that forces failures.
let platform: Awaited<
  ReturnType<typeof getPlatformProxy<{ ACME: D1Database }>>
>;
let db: D1Database;
let time: number;
const now = () => time;

const passed: Grade = { verdicts: [true], score: 3 };
function provider(fail = 0) {
  const fake = {
    calls: 0,
    async grade() {
      if (++fake.calls <= fail) throw Error("Provider offline");
      return passed;
    },
  };
  return fake;
}
const run = (grader: GradingProvider) =>
  gradePending(db, { provider: grader, now });

async function sql(query: string, ...args: unknown[]) {
  return db
    .prepare(query)
    .bind(...args)
    .run();
}
async function submit(...students: string[]) {
  for (const student of students) {
    await sql(
      "INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt) VALUES (?,?,?,1,0,0)",
      student,
      student,
      student + "@example.test",
    );
    await sql(
      "INSERT INTO submissions(batch,lab_id,student,source,received,state) VALUES ('Batch A','lab',?,'code',?,'queued')",
      student,
      time,
    );
  }
}
const submissions = async () =>
  (
    await db
      .prepare("SELECT state,score FROM submissions ORDER BY student")
      .all<{ state: string; score: number | null }>()
  ).results;
const job = () =>
  db
    .prepare("SELECT attempts,cause FROM grading_jobs ORDER BY student")
    .first<{ attempts: number; cause: string | null }>();
const usage = async () =>
  (
    await db
      .prepare(
        "SELECT month, count(*) AS used FROM grading_charges GROUP BY month ORDER BY month",
      )
      .all()
  ).results;
const limit = (monthly: number) =>
  sql("UPDATE grading_limit SET monthly=?", monthly);

// The app logs every failed grading attempt. Hide the failures these tests
// cause on purpose, so anything else in the log stands out.
const realError = console.error;
const onPurpose = ["Provider offline", "Grading timed out"];
test.beforeAll(() => {
  console.error = (...args) => {
    const [message, cause] = args;
    if (
      message === "Grading attempt failed" &&
      onPurpose.includes(cause?.message)
    )
      return;
    realError(...args);
  };
});
test.afterAll(() => {
  console.error = realError;
});

test.beforeEach(async () => {
  platform = await getPlatformProxy<{ ACME: D1Database }>({ persist: false });
  db = platform.env.ACME;
  const schema = readFileSync("db/college.sql", "utf8")
    .replace(/^--.*$/gm, "")
    .split(";")
    .filter((statement) => statement.trim());
  for (const statement of schema) await db.prepare(statement).run();
  time = Date.UTC(2030, 0, 15);
  await sql(
    "INSERT INTO labs VALUES ('Batch A','lab',0,?)",
    JSON.stringify({ tests: [] }),
  );
});
test.afterEach(() => platform.dispose());

test("a service failure is retried until grading succeeds", async () => {
  await submit("a");
  const grader = provider(2);
  await run(grader);
  expect(await submissions()).toEqual([{ state: "queued", score: null }]);
  // The retry delay has not passed.
  await run(grader);
  expect(grader.calls).toBe(1);
  time += 60_000;
  await run(grader);
  time += 60_000;
  await run(grader);
  expect(await submissions()).toEqual([{ state: "graded", score: 3 }]);
  expect(grader.calls).toBe(3);
  expect(await usage()).toEqual([{ month: "2030-01", used: 1 }]);
});

test("three failed retries flag the submission without a score", async () => {
  await submit("a");
  const grader = provider(Infinity);
  for (let i = 0; i < 6; i++) {
    await run(grader);
    time += 60_000;
  }
  expect(grader.calls).toBe(4);
  expect(await submissions()).toEqual([{ state: "unsupported", score: null }]);
  expect(await job()).toEqual({ attempts: 4, cause: "service" });
  expect(await usage()).toEqual([]);

  // Faculty retry starts a fresh set of attempts, once.
  expect(await requeue(db, "Batch A", "lab", "a")).toBe(true);
  expect(await requeue(db, "Batch A", "lab", "a")).toBe(false);
  await run(provider());
  expect(await submissions()).toEqual([{ state: "graded", score: 3 }]);
});

test("a hung provider counts as a service failure", async () => {
  await submit("a");
  await gradePending(db, {
    provider: { grade: () => new Promise<never>(() => {}) },
    now,
    timeout: 20,
  });
  expect(await submissions()).toEqual([{ state: "queued", score: null }]);
  expect((await job())!.attempts).toBe(1);
});

test("waiting at the limit uses no retries and a higher limit resumes", async () => {
  await limit(1);
  await submit("a", "b");
  const grader = provider();
  for (let i = 0; i < 6; i++) {
    await run(grader);
    time += 60_000;
  }
  expect(await submissions()).toEqual([
    { state: "graded", score: 3 },
    { state: "paused", score: null },
  ]);
  expect(grader.calls).toBe(1);
  expect(
    await db
      .prepare("SELECT attempts FROM grading_jobs WHERE student='b'")
      .first("attempts"),
  ).toBe(0);
  await limit(2);
  await run(grader);
  expect((await submissions())[1]).toEqual({ state: "graded", score: 3 });
  expect(await usage()).toEqual([{ month: "2030-01", used: 2 }]);
});

test("paused grading resumes when the month changes", async () => {
  await limit(1);
  await submit("a", "b");
  const grader = provider();
  time = Date.UTC(2030, 0, 31, 23, 59);
  await run(grader);
  await run(grader);
  expect((await submissions())[1].state).toBe("paused");
  time = Date.UTC(2030, 1, 1);
  await run(grader);
  expect((await submissions())[1].state).toBe("graded");
  expect(await usage()).toEqual([
    { month: "2030-01", used: 1 },
    { month: "2030-02", used: 1 },
  ]);
});

// A provider that holds every call until released.
function held() {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const fake = {
    calls: 0,
    release,
    async grade() {
      fake.calls++;
      await gate;
      return passed;
    },
  };
  return fake;
}

test("concurrent callers make one attempt, one result and one charge", async () => {
  await submit("a");
  const grader = held();
  const both = [run(grader), run(grader), run(grader)];
  await expect.poll(() => grader.calls).toBe(1);
  grader.release();
  await Promise.all(both);
  expect(grader.calls).toBe(1);
  expect(await submissions()).toEqual([{ state: "graded", score: 3 }]);
  expect(await usage()).toEqual([{ month: "2030-01", used: 1 }]);
});

test("concurrent callers cannot exceed the limit", async () => {
  await limit(1);
  await submit("a", "b", "c");
  const grader = held();
  const both = [run(grader), run(grader)];
  await expect.poll(() => grader.calls).toBe(1);
  grader.release();
  await Promise.all(both);
  expect(grader.calls).toBe(1);
  expect(await usage()).toEqual([{ month: "2030-01", used: 1 }]);
});

test("an abandoned attempt is picked up and its late result is ignored", async () => {
  await submit("a");
  const dead = held();
  const stale = run(dead);
  await expect.poll(() => dead.calls).toBe(1);
  time += LEASE + 1;
  await run({ grade: async () => ({ verdicts: [false], score: 0 }) });
  dead.release();
  await stale;
  expect(await submissions()).toEqual([{ state: "graded", score: 0 }]);
  expect(await usage()).toHaveLength(1);
});

test("attempts that keep dying end in review", async () => {
  await submit("a");
  await run(provider(1));
  await sql("UPDATE grading_jobs SET attempts=4, lease_until=?", time + LEASE);
  time += LEASE + 1;
  const grader = provider();
  await run(grader);
  expect(grader.calls).toBe(0);
  expect(await submissions()).toEqual([{ state: "unsupported", score: null }]);
});
