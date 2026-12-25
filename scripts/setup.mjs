import { hashPassword } from "better-auth/crypto";
import { randomBytes } from "node:crypto";
import { testDrafts } from "./test-drafts.mjs";
import { execFileSync } from "node:child_process";
import {
  rmSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";

if (!existsSync(".dev.vars"))
  writeFileSync(
    ".dev.vars",
    "BETTER_AUTH_SECRET=" + randomBytes(32).toString("hex") + "\n",
    { mode: 0o600 },
  );
mkdirSync(".wrangler", { recursive: true });
const testing = process.argv.includes("--test");
const reset = process.argv.includes("--reset");
const state = testing ? ".wrangler/test" : ".wrangler/demo";
if (testing || reset) rmSync(state, { recursive: true, force: true });
function apply(binding, file) {
  execFileSync(
    "wrangler",
    [
      "d1",
      "execute",
      binding,
      "--local",
      "--persist-to",
      state,
      "--json",
      "--file",
      file,
    ],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
}
// Test-only batches, so result tests never share an assignment.
function otherBatches(hash) {
  return ["b", "c", "d", "e", "f", "g"]
    .flatMap((batch) =>
      ["student", "faculty"].map((role) => {
        const id = `${role}-${batch}`;
        return `
    INSERT OR IGNORE INTO user (id,name,email,emailVerified,createdAt,updatedAt)
    VALUES ('${id}','North ${id}','${id}@example.test',1,unixepoch()*1000,unixepoch()*1000);
    INSERT OR IGNORE INTO account (id,accountId,providerId,userId,password,createdAt,updatedAt)
    VALUES ('${id}','${id}','credential','${id}','${hash}',unixepoch()*1000,unixepoch()*1000);
    INSERT OR IGNORE INTO members VALUES ('${id}', 'Batch ${batch.toUpperCase()}', '${role}');
  `;
      }),
    )
    .join("");
}
apply("REGISTRY", "db/registry.sql");
if (testing) apply("REGISTRY", "db/test-colleges.sql");
for (const name of testing ? ["ACME", "North", "South"] : ["ACME"]) {
  const file = ".wrangler/" + name + ".sql";
  const hash = await hashPassword(name.toLowerCase() + "-demo-2026");
  writeFileSync(
    file,
    readFileSync("db/college.sql", "utf8") +
      ["student", "faculty"]
        .map(
          (role) => `
    INSERT OR IGNORE INTO user (id,name,email,emailVerified,createdAt,updatedAt)
    VALUES ('${role}','${name} ${role === "student" ? "Student" : "Faculty"}','${role}@example.test',1,unixepoch()*1000,unixepoch()*1000);
    INSERT OR IGNORE INTO account (id,accountId,providerId,userId,password,createdAt,updatedAt)
    VALUES ('${role}','${role}','credential','${role}','${hash}',unixepoch()*1000,unixepoch()*1000);
    INSERT OR IGNORE INTO members VALUES ('${role}', 'Batch A', '${role}');
  `,
        )
        .join("") +
      (testing && name === "North" ? otherBatches(hash) : "") +
      (name === "ACME" ? readFileSync("db/demo.sql", "utf8") : "") +
      (testing && name !== "South" ? testDrafts(hash) : ""),
  );
  apply(name.toUpperCase(), file);
}
