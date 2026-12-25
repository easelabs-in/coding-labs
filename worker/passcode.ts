// One shared passcode in front of the whole public demo.
type Env = {
  BETTER_AUTH_SECRET: string;
  DEMO_PASSCODE?: string;
  SIGN_IN_LIMIT?: RateLimit;
};

const COOKIE = "__Host-dojo_pass";
const SECONDS = 7 * 24 * 60 * 60;
const encoder = new TextEncoder();

async function sign(secret: string, message: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

// Changing the passcode or the auth secret ends every earlier pass.
const pass = async (env: Env, passcode: string, expires: number) =>
  `${expires}.${await sign(env.BETTER_AUTH_SECRET, `pass:${expires}:${passcode}`)}`;

async function hasPass(request: Request, env: Env, passcode: string) {
  const value = request.headers
    .get("Cookie")
    ?.split("; ")
    .find((cookie) => cookie.startsWith(COOKIE + "="))
    ?.slice(COOKIE.length + 1);
  const expires = Number(value?.split(".")[0]);
  if (!(expires > Date.now() / 1000)) return false;
  return value === (await pass(env, passcode, expires));
}

function page(status: number, error = "") {
  return new Response(
    `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dojo Labs</title>
<style>
:root { color-scheme: light dark; --bg: #f5f5f4; --surface: #fff; --text: #141414; --muted: #525252; --border: #dcdcd9; --strong: #8f8f89; --error: #a11212 }
@media (prefers-color-scheme: dark) { :root { --bg: #101010; --surface: #181818; --text: #ededed; --muted: #b0b0b0; --border: #2f2f2f; --strong: #6b6b6b; --error: #ff9a9a } }
* { box-sizing: border-box }
body { margin: 0; min-height: 100vh; display: flex; flex-direction: column; background: var(--bg); color: var(--text); font: 15px/1.5 system-ui, sans-serif }
header { padding: 16px 24px; background: var(--surface); border-bottom: 1px solid var(--border); font-weight: 700; font-size: 18px }
main { flex: 1; display: flex; align-items: center; justify-content: center; padding: 32px 20px }
form { width: 100%; max-width: 340px; display: flex; flex-direction: column; gap: 12px; padding: 24px; background: var(--surface); border: 1px solid var(--border); border-radius: 12px }
h1 { margin: 0; font-size: 18px }
p { margin: 0; color: var(--muted) }
p[role=alert] { color: var(--error) }
input, button { height: 40px; padding: 0 12px; border-radius: 6px; font: inherit }
input { border: 1px solid var(--strong); background: var(--surface); color: var(--text) }
button { border: 0; background: var(--text); color: var(--surface); cursor: pointer }
</style>
<header>Dojo Labs</header>
<main>
<form method="post" action="/passcode">
<h1>This demo is private</h1>
<p>Enter the passcode you were given.</p>
<input type="password" name="passcode" aria-label="Passcode" placeholder="Passcode" autocomplete="current-password" required autofocus>
<button>Continue</button>
${error && `<p role="alert">${error}</p>`}
</form>
</main>
</html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
      },
    },
  );
}

// Returns what a visitor without a pass gets, or null to let them through.
export async function passcodeGate(request: Request, env: Env) {
  const passcode = env.DEMO_PASSCODE;
  // Closed rather than open when the secret is missing.
  if (!passcode || !env.BETTER_AUTH_SECRET)
    return new Response("Demo unavailable", { status: 503 });
  const url = new URL(request.url);
  if (request.method === "POST" && url.pathname === "/passcode") {
    if (request.headers.get("Origin") !== url.origin)
      return new Response("Invalid origin", { status: 403 });
    if (env.SIGN_IN_LIMIT) {
      const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
      const { success } = await env.SIGN_IN_LIMIT.limit({
        key: "passcode:" + ip,
      });
      if (!success) return page(429, "Too many tries. Wait a minute.");
    }
    const form = await request.formData().catch(() => null);
    const given = String(form?.get("passcode") ?? "").trim();
    const key = env.BETTER_AUTH_SECRET;
    // Comparing digests does not reveal how much of a guess was right.
    if ((await sign(key, given)) !== (await sign(key, passcode)))
      return page(401, "Wrong passcode. Try again.");
    const expires = Math.floor(Date.now() / 1000) + SECONDS;
    return new Response(null, {
      status: 303,
      headers: {
        Location: "/",
        "Set-Cookie": `${COOKIE}=${await pass(env, passcode, expires)}; Path=/; Max-Age=${SECONDS}; HttpOnly; Secure; SameSite=Lax`,
        "Cache-Control": "no-store",
      },
    });
  }
  if (await hasPass(request, env, passcode)) return null;
  if (url.pathname.startsWith("/api/"))
    return Response.json(
      { error: "Passcode required" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  return page(401);
}
