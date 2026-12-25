import { labRequest } from "./lab";
import { draftRequest } from "./drafts";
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
};

const resolveCollege = (env: Bindings, hostname: string) =>
  Effect.gen(function* () {
    const row = yield* Effect.tryPromise(() =>
      env.REGISTRY.prepare(
        "SELECT name, binding FROM colleges WHERE hostname = ?",
      )
        .bind(hostname)
        .first<{ name: string; binding: string }>(),
    );
    if (
      !row ||
      (row.binding !== "ACME" &&
        row.binding !== "NORTH" &&
        row.binding !== "SOUTH")
    )
      return null;
    return { name: row.name, database: env[row.binding] };
  });

const app = new Hono<{ Bindings: Bindings }>();
app.all("*", async (c) => {
  const url = new URL(c.req.url);
  const college = await Effect.runPromise(resolveCollege(c.env, url.hostname));
  if (!college) return c.text("Unknown college", 404);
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
  const auth = betterAuth({
    baseURL: url.origin,
    secret: c.env.BETTER_AUTH_SECRET,
    database: college.database,
    emailAndPassword: { enabled: true, disableSignUp: true },
  });
  c.header("Cache-Control", "no-store");
  if (url.pathname === "/api/college") return c.json({ name: college.name });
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
export default app;
