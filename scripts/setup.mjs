import { hashPassword } from "better-auth/crypto";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

if (!existsSync(".dev.vars"))
  writeFileSync(
    ".dev.vars",
    "BETTER_AUTH_SECRET=" + randomBytes(32).toString("hex") + "\n",
    { mode: 0o600 },
  );
mkdirSync(".wrangler", { recursive: true });
function apply(binding, file) {
  execFileSync(
    "wrangler",
    ["d1", "execute", binding, "--local", "--json", "--file", file],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
}
apply("REGISTRY", "db/registry.sql");
for (const name of ["North", "South"]) {
  const file = ".wrangler/" + name + ".sql";
  const hash = await hashPassword(name.toLowerCase() + "-demo-2026");
  writeFileSync(
    file,
    readFileSync("db/college.sql", "utf8") +
      `
    INSERT OR IGNORE INTO user (id,name,email,emailVerified,createdAt,updatedAt)
    VALUES ('student','${name} Student','student@example.test',1,unixepoch()*1000,unixepoch()*1000);
    INSERT OR IGNORE INTO account (id,accountId,providerId,userId,password,createdAt,updatedAt)
    VALUES ('student','student','credential','student','${hash}',unixepoch()*1000,unixepoch()*1000);
  `,
  );
  apply(name.toUpperCase(), file);
}
