// A real browser for the user-tester agent. It stays open between commands and
// runs against a throwaway copy of the app, so local demo data is never touched.
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(import.meta.url), "../..");
const home = join(root, ".wrangler/user-tester");
const current = join(home, "current.json");
const idleLimit = 30 * 60 * 1000;
const help = `Usage: node scripts/user-tester.mjs <command>
  start [git-ref]            build that commit (default HEAD) and open the browser
  open <who> <url>           each <who> is a separate signed-out browser
  look <who>                 list what is on screen, with [ref=...] handles
  click <who> <ref>
  fill <who> <ref> <text>
  select <who> <ref> <option>
  press <who> <key>
  dialog <who> accept|cancel answer for the next pop-up (default cancel)
  size <who> phone|desktop
  network <who> offline|online
  reload <who>
  wait <who> <text>          wait up to 20 seconds for text to appear
  shot <who> <name>          save a screenshot and print its path
  stop                       close everything and delete the throwaway copy`;

const readRun = () => JSON.parse(readFileSync(current, "utf8"));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const freePort = () =>
  new Promise((done) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

async function call(run, body) {
  const response = await fetch(`http://127.0.0.1:${run.control}`, {
    method: "POST",
    headers: { authorization: run.token },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw Error(text);
  return text;
}

function removeCopy(run) {
  // Only ever delete the directory this script created.
  if (!run.copy.startsWith(join(realpathSync(tmpdir()), "dojo-user-tester-")))
    throw Error("Refusing to delete " + run.copy);
  try {
    execFileSync("git", ["worktree", "remove", "--force", run.copy], {
      cwd: root,
      stdio: "ignore",
    });
  } catch {
    rmSync(run.copy, { recursive: true, force: true });
    execFileSync("git", ["worktree", "prune"], { cwd: root });
  }
}

async function start(ref = "HEAD") {
  if (existsSync(current)) {
    const alive = await call(readRun(), ["ping"]).catch(() => null);
    if (alive) throw Error("A run is already open. Use it or stop it first.");
    removeCopy(readRun());
    rmSync(current);
  }
  const commit = execFileSync(
    "git",
    ["rev-parse", "--verify", "--end-of-options", ref + "^{commit}"],
    { cwd: root, encoding: "utf8" },
  ).trim();
  const id = new Date().toISOString().replace(/[:.]/g, "-");
  const shots = join(home, id);
  mkdirSync(shots, { recursive: true });
  const copy = mkdtempSync(join(realpathSync(tmpdir()), "dojo-user-tester-"));
  const run = {
    copy,
    shots,
    commit,
    port: await freePort(),
    inspector: await freePort(),
    control: await freePort(),
    token: crypto.randomUUID(),
  };
  const inCopy = (command, ...args) =>
    execFileSync(command, args, {
      cwd: copy,
      stdio: ["ignore", "ignore", "inherit"],
    });
  try {
    execFileSync("git", ["worktree", "add", "--detach", copy, commit], {
      cwd: root,
      stdio: "ignore",
    });
    inCopy("pnpm", "install", "--frozen-lockfile");
    inCopy("pnpm", "exec", "node", "scripts/setup.mjs", "--test");
    inCopy("pnpm", "build");
    writeFileSync(current, JSON.stringify(run), { mode: 0o600 });
    const log = openSync(join(shots, "app.log"), "a");
    spawn(process.execPath, [fileURLToPath(import.meta.url), "serve"], {
      detached: true,
      stdio: ["ignore", log, log],
    }).unref();
    let ready = false;
    for (let i = 0; i < 120 && !ready; i++) {
      await sleep(500);
      ready = await call(run, ["ping"]).catch(() => false);
    }
    if (!ready) throw Error("The app did not start. See " + shots + "/app.log");
  } catch (error) {
    await call(run, ["stop"]).catch(() => removeCopy(run));
    rmSync(current, { force: true });
    throw error;
  }
  const site = (name) => `http://${name}.localhost:${run.port}`;
  return `Ready at commit ${commit.slice(0, 7)}.
${site("acme")}   has sample assignments    password acme-demo-2026
${site("north")}  has nothing published yet password north-demo-2026
Emails on both: student@example.test, faculty@example.test
Screenshots: ${shots}`;
}

async function serve() {
  const run = readRun();
  const { chromium } = createRequire(join(run.copy, "package.json"))(
    "@playwright/test",
  );
  const app = spawn(
    "pnpm",
    // prettier-ignore
    ["exec", "wrangler", "dev", "--local", "--persist-to", ".wrangler/test",
     "--port", String(run.port), "--inspector-port", String(run.inspector)],
    { cwd: run.copy, detached: true, stdio: ["ignore", "inherit", "inherit"] },
  );
  const browser = await chromium.launch();
  const people = new Map();
  let lastUsed = Date.now();
  let closing = false;

  async function close() {
    if (closing) return;
    closing = true;
    await browser.close().catch(() => {});
    try {
      process.kill(-app.pid, "SIGTERM");
    } catch {}
    await sleep(1500);
    try {
      process.kill(-app.pid, "SIGKILL");
    } catch {}
    removeCopy(run);
    rmSync(current, { force: true });
  }
  const local = (url) => {
    const { protocol, hostname } = new URL(url);
    return (
      ["blob:", "data:", "about:"].includes(protocol) ||
      hostname === "localhost" ||
      hostname.endsWith(".localhost")
    );
  };
  async function addPerson(who) {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    await context.route("**/*", (route) =>
      local(route.request().url()) ? route.continue() : route.abort(),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const person = { context, page, notes: [], answer: "cancel" };
    page.on("dialog", async (dialog) => {
      person.notes.push(
        `Pop-up "${dialog.message()}" answered: ${person.answer}`,
      );
      await (person.answer === "accept" ? dialog.accept() : dialog.dismiss());
      person.answer = "cancel";
    });
    page.on("pageerror", (e) => person.notes.push("Page error: " + e.message));
    page.on("requestfailed", (r) => {
      if (!local(r.url()))
        person.notes.push("Blocked outside link: " + r.url());
    });
    people.set(who, person);
    return person;
  }
  async function look({ page, notes }) {
    const seen = notes.splice(0).map((note) => "! " + note);
    return [page.url(), ...seen, await page.ariaSnapshot({ mode: "ai" })].join(
      "\n",
    );
  }
  async function handle([command, who, target, ...rest]) {
    if (command === "ping") {
      const up = await fetch(`http://127.0.0.1:${run.port}`).catch(() => null);
      if (!up) throw Error("Starting");
      return "ok";
    }
    if (command === "stop") {
      await close();
      return `Stopped. Screenshots kept in ${run.shots}`;
    }
    if (command === "open") {
      if (!local(target)) throw Error("Only localhost addresses are allowed.");
      const person = people.get(who) ?? (await addPerson(who));
      await person.page.goto(target);
      await person.page.waitForTimeout(500);
      return look(person);
    }
    const person = people.get(who);
    if (!person) throw Error(`Open a page for "${who}" first.`);
    const { page, context } = person;
    const element = () => page.locator("aria-ref=" + target);
    const text = rest.join(" ");
    if (command === "click") await element().click();
    else if (command === "fill") await element().fill(text);
    else if (command === "select") await element().selectOption(text);
    else if (command === "press") await page.keyboard.press(target);
    else if (command === "reload") await page.reload();
    else if (command === "wait")
      await page
        .getByText([target, ...rest].join(" "))
        .first()
        .waitFor({ timeout: 20000 });
    else if (command === "dialog") {
      if (!["accept", "cancel"].includes(target))
        throw Error("Use accept or cancel.");
      person.answer = target;
      return `The next pop-up will be answered: ${target}`;
    } else if (command === "network") {
      if (!["offline", "online"].includes(target))
        throw Error("Use offline or online.");
      await context.setOffline(target === "offline");
    } else if (command === "size") {
      if (!["phone", "desktop"].includes(target))
        throw Error("Use phone or desktop.");
      await page.setViewportSize(
        target === "phone"
          ? { width: 390, height: 844 }
          : { width: 1280, height: 800 },
      );
    } else if (command === "shot") {
      const name = String(target).replace(/[^\w-]/g, "-");
      const path = join(
        run.shots,
        `${who.replace(/[^\w-]/g, "-")}-${name}.png`,
      );
      await page.screenshot({ path });
      return path;
    } else if (command !== "look") throw Error(help);
    if (command !== "look") await page.waitForTimeout(500);
    return look(person);
  }
  createServer(async (request, response) => {
    if (request.headers.authorization !== run.token)
      return response.writeHead(403).end();
    let body = "";
    for await (const chunk of request) body += chunk;
    const command = JSON.parse(body);
    if (command[0] !== "ping") lastUsed = Date.now();
    try {
      response.end(await handle(command));
    } catch (error) {
      response.writeHead(400).end(error.message);
    }
    if (closing) process.exit();
  }).listen(run.control, "127.0.0.1");
  setInterval(async () => {
    if (Date.now() - lastUsed < idleLimit) return;
    await close();
    process.exit();
  }, 60000);
}

const [command, ...args] = process.argv.slice(2);
try {
  if (command === "serve") await serve();
  else if (command === "start") console.log(await start(args[0]));
  else if (!command || command === "help") console.log(help);
  else if (!existsSync(current)) throw Error("Nothing is open. Run start.");
  else console.log(await call(readRun(), [command, ...args]));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
