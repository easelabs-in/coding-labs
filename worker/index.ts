import { labRequest } from "./lab";
import { draftRequest } from "./drafts";
import { gradePending } from "./grading";
import { runSql } from "./reset";
import { hashDemoPassword, verifyDemoPassword } from "./demo-password";
import { demoLogin } from "./demo-login";
import { passcodeGate } from "./passcode";
import resetSql from "../db/demo-reset.sql";
import demoSql from "../db/demo.sql";
import { Hono } from "hono";
import { betterAuth } from "better-auth";
import { Effect } from "effect";

type Bindings = {
  REGISTRY: D1Database;
  ACME: D1Database;
  NORTH: D1Database;
  SOUTH: D1Database;
  BETTER_AUTH_SECRET: string;
  ASSETS: Fetcher;
  // Set only by wrangler.demo.jsonc.
  SIGN_IN_LIMIT?: RateLimit;
  DEMO_RESET?: string;
  DEMO_PASSWORDS?: string;
  DEMO_LOGIN?: string;
  DEMO_GATE?: string;
  DEMO_PASSCODE?: string;
};

// Must match a cron in wrangler.demo.jsonc.
const HOURLY_RESET = "0 * * * *";
const COLLEGE_BINDINGS = ["ACME", "NORTH", "SOUTH"] as const;
const isCollegeBinding = (
  name: string,
): name is (typeof COLLEGE_BINDINGS)[number] =>
  (COLLEGE_BINDINGS as readonly string[]).includes(name);
// The only Better Auth routes the app uses. Others could change a shared account.
const AUTH_ROUTES = new Set([
  "POST /api/auth/sign-in/email",
  "POST /api/auth/sign-out",
  "GET /api/auth/get-session",
]);

const resolveCollege = (env: Bindings, hostname: string) =>
  Effect.gen(function* () {
    const row = yield* Effect.tryPromise(() =>
      env.REGISTRY.prepare(
        "SELECT name, binding FROM colleges WHERE hostname = ?",
      )
        .bind(hostname)
        .first<{ name: string; binding: string }>(),
    );
    if (!row || !isCollegeBinding(row.binding)) return null;
    return { name: row.name, database: env[row.binding] };
  });

const createAuth = (env: Bindings, database: D1Database, origin: string) =>
  betterAuth({
    baseURL: origin,
    secret: env.BETTER_AUTH_SECRET,
    database,
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      // Without this, Better Auth uses its slow default.
      ...(env.DEMO_PASSWORDS === "fast" && {
        password: { hash: hashDemoPassword, verify: verifyDemoPassword },
      }),
    },
    // SIGN_IN_LIMIT replaces the in-memory limiter.
    rateLimit: { enabled: false },
    plugins: env.DEMO_LOGIN === "on" ? [demoLogin] : [],
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
  });

// Building Better Auth costs more CPU than a request may use on the free plan,
// so each college database keeps its own instance for as long as the Worker runs.
const instances = new WeakMap<D1Database, ReturnType<typeof createAuth>>();
function authFor(env: Bindings, database: D1Database, origin: string) {
  let auth = instances.get(database);
  if (!auth || auth.options.baseURL !== origin) {
    auth = createAuth(env, database, origin);
    instances.set(database, auth);
  }
  return auth;
}

const app = new Hono<{ Bindings: Bindings }>();
app.all("*", async (c) => {
  const url = new URL(c.req.url);
  const college = await Effect.runPromise(resolveCollege(c.env, url.hostname));
  if (!college) return c.text("Unknown college", 404);
  if (url.protocol === "http:" && !url.hostname.endsWith(".localhost")) {
    url.protocol = "https:";
    return c.redirect(url.href, 308);
  }
  if (c.env.DEMO_GATE === "on") {
    const blocked = await passcodeGate(c.req.raw, c.env);
    if (blocked) return blocked;
  }
  if (!url.pathname.startsWith("/api/")) {
    const asset = await c.env.ASSETS.fetch(c.req.raw);
    const response = new Response(asset.body, asset);
    response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
    response.headers.set("Cross-Origin-Embedder-Policy", "require-corp");
    if (url.pathname === "/practice.js") {
      response.headers.set(
        "Content-Security-Policy",
        `default-src 'none'; script-src 'wasm-unsafe-eval' 'unsafe-eval' ${url.origin}/python/; connect-src ${url.origin}/python/`,
      );
    }
    return response;
  }
  if (!c.env.BETTER_AUTH_SECRET) return c.text("Sign-in unavailable", 503);
  const route = `${c.req.method} ${url.pathname}`;
  const demoSignIn =
    c.env.DEMO_LOGIN === "on" && route === "POST /api/auth/demo-sign-in";
  if (
    url.pathname.startsWith("/api/auth/") &&
    !AUTH_ROUTES.has(route) &&
    !demoSignIn
  )
    return c.notFound();
  // Another website must not be able to sign a visitor in.
  if (demoSignIn && c.req.header("Origin") !== url.origin)
    return c.json({ error: "Invalid origin" }, 403);
  // Checked before password hashing, which is the expensive step.
  if (
    (route === "POST /api/auth/sign-in/email" || demoSignIn) &&
    c.env.SIGN_IN_LIMIT
  ) {
    const { success } = await c.env.SIGN_IN_LIMIT.limit({
      key: c.req.header("cf-connecting-ip") ?? "unknown",
    });
    if (!success) return c.json({ error: "Too many sign-in attempts" }, 429);
  }
  c.header("Cache-Control", "no-store");
  if (url.pathname === "/api/college")
    return c.json({
      name: college.name,
      demoLogin: c.env.DEMO_LOGIN === "on",
    });
  const auth = authFor(c.env, college.database, url.origin);
  if (["/api/me", "/api/lab", "/api/draft"].includes(url.pathname)) {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: "Sign in required" }, 401);
    if (url.pathname === "/api/lab")
      return Effect.runPromise(
        labRequest(college.database, session.user.id, c.req.raw, (task) =>
          c.executionCtx.waitUntil(task),
        ),
      );
    if (url.pathname === "/api/draft")
      return Effect.runPromise(
        draftRequest(college.database, session.user.id, c.req.raw),
      );
    return c.json({ name: session.user.name });
  }
  if (url.pathname.startsWith("/api/auth/")) return auth.handler(c.req.raw);
  return c.notFound();
});

// Grading otherwise resumes only when someone loads a page.
async function gradeAll(env: Bindings) {
  const { results } = await env.REGISTRY.prepare(
    "SELECT binding FROM colleges",
  ).all<{ binding: string }>();
  for (const { binding } of results)
    if (isCollegeBinding(binding) && env[binding])
      await gradePending(env[binding]);
}

export default {
  fetch: app.fetch,
  async scheduled({ cron }, env) {
    if (cron !== HOURLY_RESET) return gradeAll(env);
    if (env.DEMO_RESET === "on") await runSql(env.ACME, resetSql, demoSql);
  },
} satisfies ExportedHandler<Bindings>;
