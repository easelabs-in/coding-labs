// Seeds or wipes the database behind wrangler.demo.jsonc. See DEPLOY.md.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { accountSql, registrySql } from "./demo-sql.mjs";
import { hashDemoPassword } from "../worker/demo-password.ts";

const [command, target] = process.argv.slice(2);
if (
  !["seed", "reset"].includes(command) ||
  !["--local", "--remote"].includes(target)
) {
  console.error("Usage: pnpm demo <seed|reset> <--local|--remote>");
  process.exit(1);
}
const place =
  target === "--local"
    ? ["--local", "--persist-to", ".wrangler/demo-config"]
    : ["--remote"];
const d1 = (...args) =>
  execFileSync(
    "wrangler",
    ["d1", ...args, ...place, "--config", "wrangler.demo.jsonc"],
    { stdio: "inherit" },
  );
function execute(binding, sql) {
  const file = ".wrangler/demo-" + binding.toLowerCase() + ".sql";
  writeFileSync(file, sql, { mode: 0o600 });
  d1("execute", binding, "--file", file, "--yes");
}
mkdirSync(".wrangler", { recursive: true });
const demo = readFileSync("db/demo.sql", "utf8");

if (command === "reset")
  execute("ACME", readFileSync("db/demo-reset.sql", "utf8") + demo);
else {
  d1("migrations", "apply", "REGISTRY");
  d1("migrations", "apply", "ACME");
  const passwords = {
    student: randomBytes(15).toString("base64url"),
    faculty: randomBytes(15).toString("base64url"),
  };
  const hashes = {};
  for (const [role, password] of Object.entries(passwords))
    hashes[role] = await hashDemoPassword(password);
  // Saved first, so a failed run never leaves unknown passwords online.
  const file = ".env.demo-passwords" + (target === "--local" ? ".local" : "");
  writeFileSync(
    file,
    Object.entries(passwords)
      .map(([role, password]) => `${role}@example.test ${password}\n`)
      .join(""),
    { mode: 0o600 },
  );
  execute("REGISTRY", registrySql);
  execute("ACME", accountSql(hashes) + demo);
  console.log("New passwords are in " + file);
}
