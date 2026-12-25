import { createAuthEndpoint, APIError } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import type { BetterAuthPlugin } from "better-auth";

// One-click sign-in for the public demo, with no password in the browser.
// Anyone can use it, so only wrangler.demo.jsonc turns it on.
export const demoLogin = {
  id: "demo-login",
  endpoints: {
    demoSignIn: createAuthEndpoint(
      "/demo-sign-in",
      { method: "POST" },
      async (ctx) => {
        // The seeded user IDs are the role names.
        const role = (ctx.body as { role?: unknown } | undefined)?.role;
        if (role !== "student" && role !== "faculty")
          throw new APIError("BAD_REQUEST");
        const user = await ctx.context.internalAdapter.findUserById(role);
        if (!user) throw new APIError("NOT_FOUND");
        const session = await ctx.context.internalAdapter.createSession(
          user.id,
        );
        await setSessionCookie(ctx, { session, user });
        return ctx.json({ role });
      },
    ),
  },
} satisfies BetterAuthPlugin;
