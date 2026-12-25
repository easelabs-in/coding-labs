// Runs the real Worker with the demo settings from wrangler.demo.jsonc.
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createTestHarness, getPlatformProxy } from "wrangler";
import { accountSql, registrySql } from "../scripts/demo-sql.mjs";
import { runSql } from "../worker/reset";
import { hashDemoPassword } from "../worker/demo-password";

const origin = "https://dojo.easelabs.in";
const password = "only-used-by-this-test";
const demo = readFileSync("db/demo.sql", "utf8");
// Wiped by db/demo-reset.sql, or listed here on purpose.
const kept = ["account", "grading_limit", "members", "user"];

// Requests go to the Worker directly. server.fetch passes through a local
// proxy that turns HTTPS into HTTP, which would hide the redirect rule.
test.describe.configure({ mode: "serial" });
const server = createTestHarness({
  workers: [
    {
      configPath: "wrangler.demo.jsonc",
      secrets: { BETTER_AUTH_SECRET: "test-secret-".repeat(4) },
    },
  ],
});
type Env = { ACME: D1Database; REGISTRY: D1Database };
const worker = () => server.getWorker<Env>();
let db: D1Database;

test.beforeAll(async () => {
  await server.listen();
  await worker().applyD1Migrations("REGISTRY");
  await worker().applyD1Migrations("ACME");
  const env = await worker().getEnv();
  db = env.ACME;
  const hash = await hashDemoPassword(password);
  await runSql(env.REGISTRY, registrySql);
  await runSql(db, accountSql({ student: hash, faculty: hash }), demo);
});
test.afterAll(() => server.close());

const signIn = (ip: string, secret = password) =>
  worker().fetch(origin + "/api/auth/sign-in/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      "cf-connecting-ip": ip,
    },
    body: JSON.stringify({ email: "student@example.test", password: secret }),
  });
const count = async (table: string) =>
  (await db.prepare(`SELECT count(*) AS n FROM ${table}`).first<number>("n"))!;

test("HTTP redirects to HTTPS and unknown hosts are rejected", async () => {
  const response = await worker().fetch("http://dojo.easelabs.in/a?b=1", {
    redirect: "manual",
  });
  expect(response.status).toBe(308);
  expect(response.headers.get("location")).toBe(origin + "/a?b=1");
  const unknown = await worker().fetch("https://acme.easelabs.in/api/college");
  expect(unknown.status).toBe(404);
});

test("visitors see the Dojo Labs name", async () => {
  const response = await worker().fetch(origin + "/api/college");
  expect(await response.json()).toEqual({ name: "Dojo Labs", demoLogin: true });
});

test("only sign-in, sign-out and session are open", async () => {
  const signedIn = await signIn("10.0.0.1");
  expect(signedIn.status).toBe(200);
  const cookie = signedIn.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  const call = (path: string, body?: object) =>
    worker().fetch(origin + "/api/auth/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        Cookie: cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: body && JSON.stringify(body),
    });
  for (const [path, body] of [
    [
      "change-password",
      { currentPassword: password, newPassword: "x".repeat(12) },
    ],
    ["update-user", { name: "Changed" }],
    ["revoke-sessions", {}],
    ["change-email", { newEmail: "new@example.test" }],
    ["delete-user", {}],
    ["sign-up/email", { email: "a@example.test", password, name: "A" }],
  ] as const)
    expect((await call(path, body)).status, path).toBe(404);
  expect((await call("list-sessions")).status).toBe(404);
  expect((await call("get-session")).status).toBe(200);
  expect((await call("sign-out", {})).status).toBe(200);
  expect((await signIn("10.0.0.1")).status).toBe(200);
});

test("one click signs in as a student or faculty, and nothing else", async () => {
  const demo = (role: string, ip: string, from = origin) =>
    worker().fetch(origin + "/api/auth/demo-sign-in", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: from,
        "cf-connecting-ip": ip,
      },
      body: JSON.stringify({ role }),
    });
  for (const role of ["student", "faculty"]) {
    const response = await demo(role, "10.0.1.1");
    expect(response.status, role).toBe(200);
    const cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    const lab = await worker().fetch(origin + "/api/lab", {
      headers: { Cookie: cookie },
    });
    expect(((await lab.json()) as { role: string }).role).toBe(role);
  }
  expect((await demo("admin", "10.0.1.1")).status).toBe(400);
  const elsewhere = await demo("student", "10.0.1.1", "https://example.com");
  expect(elsewhere.status).toBe(403);
});

test("sign-in attempts are limited for each address", async () => {
  const statuses = [];
  for (let i = 0; i < 12; i++)
    statuses.push((await signIn("10.0.0.2", "wrong-password")).status);
  expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
  expect(statuses.slice(10)).toEqual([429, 429]);
  expect((await signIn("10.0.0.3")).status).toBe(200);
});

test("the every minute timer grades waiting work", async () => {
  await db
    .prepare(
      "INSERT INTO submissions(batch,lab_id,student,source,received,state) VALUES ('Batch A','reverse','student','print(input()[::-1])',0,'queued')",
    )
    .run();
  await worker().scheduled({ cron: "* * * * *" });
  await expect
    .poll(() =>
      db
        .prepare("SELECT score FROM submissions WHERE lab_id='reverse'")
        .first<number>("score"),
    )
    .toBe(10);
});

test("the nightly timer wipes demo work and keeps accounts", async () => {
  await db.batch(
    [
      "INSERT INTO release_rules VALUES ('Batch A','reverse','immediate')",
      "INSERT INTO exclusions VALUES ('Batch A','reverse',0,'faculty',0)",
      "INSERT INTO score_reviews VALUES ('Batch A','reverse','student',0)",
      "INSERT INTO verification VALUES ('v','a','b',0,0,0)",
      "INSERT INTO drafts(batch,lab_id,student,editor,source) VALUES ('Batch A','reverse','student','tab','x')",
      "UPDATE labs SET deadline=0",
    ].map((sql) => db.prepare(sql)),
  );
  await worker().scheduled({ cron: "0 0 * * *" });
  await expect.poll(() => count("release_rules")).toBe(0);
  for (const table of [
    "session",
    "verification",
    "exclusions",
    "score_reviews",
    "drafts",
  ])
    expect(await count(table), table).toBe(0);
  // The seed is back: three labs, two submissions and fresh deadlines.
  expect(await count("labs")).toBe(3);
  expect(await count("submissions")).toBe(2);
  expect(await count("labs WHERE lab_id='reverse' AND deadline>0")).toBe(1);
  expect(await count("user")).toBe(2);
  expect((await signIn("10.0.0.4")).status).toBe(200);
});

test("every table is wiped or deliberately kept", async () => {
  const { results } = await db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name<>'d1_migrations'",
    )
    .all<{ name: string }>();
  const wiped = [
    ...readFileSync("db/demo-reset.sql", "utf8").matchAll(
      /^DELETE FROM (\w+);/gm,
    ),
  ].map((match) => match[1]);
  expect([...wiped, ...kept].sort()).toEqual(results.map((t) => t.name).sort());
});

// A table added to db/*.sql also needs a numbered migration.
test("migrations build the same tables as local setup", async () => {
  const platform = await getPlatformProxy<{ NORTH: D1Database }>({
    persist: false,
  });
  const schema = async (database: D1Database) =>
    (
      await database
        .prepare(
          "SELECT type,name,sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name<>'d1_migrations' AND name<>'colleges' ORDER BY name",
        )
        .all<{ type: string; name: string; sql: string }>()
    ).results.map((row) => ({ ...row, sql: row.sql.replace(/[\s"]/g, "") }));
  try {
    await runSql(platform.env.NORTH, readFileSync("db/college.sql", "utf8"));
    expect(await schema(db)).toEqual(await schema(platform.env.NORTH));
  } finally {
    await platform.dispose();
  }
  const registry = (await worker().getEnv()).REGISTRY;
  const local = await getPlatformProxy<{ SOUTH: D1Database }>({
    persist: false,
  });
  const table = (database: D1Database) =>
    database
      .prepare("SELECT sql FROM sqlite_master WHERE name='colleges'")
      .first<string>("sql");
  try {
    await runSql(local.env.SOUTH, readFileSync("db/registry.sql", "utf8"));
    expect(await table(registry)).toBe(await table(local.env.SOUTH));
  } finally {
    await local.dispose();
  }
});
