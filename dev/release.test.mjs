// The release in one command, on an invented page and without a browser:   node --test dev/release.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { cspNames } from "../rules.js";
import { LETTERS, cspOf, hashesOf, lacks, withHashes } from "./eyes-hashes.mjs";
import { look, plan, wrongWith } from "./release.mjs";
import { start } from "./mock-api.mjs";
import { frontPage, shell } from "./stand-in.mjs";

const OLD = frontPage(), NEW = frontPage({ day: "Later", code: "\n  window.other = 1;" });
const app = (pages, number) => { const f = shell(pages, number); return { index: String(f["/index.html"]), version: String(f["/version.js"]), sw: String(f["/sw.js"]) }; };

test("the app lets its own letters in and those the page carries, today and after every release", () => {
  const index = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(cspOf(index), /; font-src 'self' data:; /);
  const bare = "default-src 'self'; style-src 'self'; script-src 'self'";
  assert.equal(withHashes(bare, { script: [], style: [] }), `default-src 'self'; ${LETTERS}; style-src 'self'; script-src 'self'`);
  assert.equal(withHashes("default-src 'self'; font-src data:; script-src 'self'", { script: [], style: [] }), `default-src 'self'; script-src 'self'; ${LETTERS}`, "a wrong rule is replaced");
});
test("the check fails without the rule for letters, and without a script or a style of the page", () => {
  const right = withHashes("style-src 'self'; script-src 'self'", hashesOf(OLD));
  assert.deepEqual(lacks(right, OLD), []);
  assert.deepEqual(lacks(right.replace(`${LETTERS}; `, ""), OLD), [`the rule ${LETTERS}`]);
  assert.deepEqual(lacks(right.replace(LETTERS, "font-src data:"), OLD), [`the rule ${LETTERS}`], "that one would take the app's own letters away");
  assert.deepEqual(lacks(right, NEW), ["1 of its scripts"]);
  assert.deepEqual(lacks(right, OLD.replace("font-size: 34px", "font-size: 35px")), ["1 of its styles"]);
});
test("a release names the new page and still the one that is live", async () => {
  const r = plan({ ...app([OLD], "1.5.0"), page: NEW, before: OLD, live: "1.4.1" });
  assert.equal(r.number, "1.5.0", "the folder is ahead of the live app already");
  assert.equal(await cspNames(cspOf(r.index), NEW), true); assert.equal(await cspNames(cspOf(r.index), OLD), true, "until the new data is there the old page still runs");
  const next = frontPage({ code: "\n  window.third = 1;" }), after = plan({ ...r, page: next, before: NEW, live: "1.5.0" });
  assert.equal(await cspNames(cspOf(after.index), OLD), false, "one release later nobody needs it");
  assert.equal(after.number, "1.5.1", "a phone takes a new app only by a new number"); assert.match(after.version, /"1\.5\.1"/); assert.match(after.sw, /"mkr-shell-v1\.5\.1"/);
  assert.equal(plan({ ...app([OLD], "1.5.0"), page: NEW, live: "1.9.9" }).number, "1.9.10");
  assert.deepEqual(plan({ ...r, page: NEW, before: OLD, live: "1.4.1" }), r, "twice gives the same");
});
test("a page that may not go out is refused with its reason", () => {
  assert.equal(wrongWith(NEW), "");
  assert.match(wrongWith("<p>no page</p>"), /not a page/); assert.match(wrongWith("<!doctype html><p>x</p>"), /no script/);
  assert.match(wrongWith(NEW.replace("<body>", '<body><p id="test-data">Test data</p>')), /--bare/);
  assert.match(wrongWith(NEW.replace("<head>", '<head><meta name="mkr-limit" content="100">')), /100 are allowed/);
  assert.throws(() => plan({ ...app([OLD], "1.5.0"), sw: 'const SHELL = "mkr-shell-v1.4.9";', page: NEW }), /same number/);
});
test("the data waits until the live app runs this page", async () => {
  const s = await start({ port: 0, data: "none" }), address = `http://127.0.0.1:${s.port}/`;
  try {
    s.cfg.shell = shell([OLD], "1.4.1"); assert.match(await look({ address, page: NEW, number: "1.5.0" }), /is 1\.4\.1, not 1\.5\.0/);
    s.cfg.shell = shell([OLD], "1.5.0"); assert.match(await look({ address, page: NEW, number: "1.5.0" }), /lacks 1 of its scripts/);
    s.cfg.shell = shell([NEW, OLD], "1.5.0"); assert.equal(await look({ address, page: NEW, number: "1.5.0" }), "");
  } finally { await s.close(); }
  assert.notEqual(await look({ address, page: NEW, number: "1.5.0" }), "", "nobody answers: no");
});

// ---------- the command itself, in both folders as they lie on a PC: each a copy of an invented origin beside it, no network ----------
const git = (dir, ...a) => execFileSync("git", ["-C", dir, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const put = (dir, files) => { for (const [p, s] of Object.entries(files)) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), s); } git(dir, "add", "-A"); git(dir, "commit", "-q", "--allow-empty", "-m", "x"); };
const HEAVY = OLD.replace("</body>", () => `<script type="application/json" id="night2">"${"a".repeat(1.4e6)}"</script></body>`); // as heavy as a page with a night in it
let made = "";
/** The app 1.4.1 and this page are live; the app's folder is ahead of it with 1.5.0. */
function copies(t) {
  if (!made) {
    made = mkdtempSync(join(tmpdir(), "mkr-release-")); process.on("exit", () => rmSync(made, { recursive: true, force: true, maxRetries: 5 }));
    const at = (p) => readFileSync(new URL("../" + p, import.meta.url)), old = app([OLD], "1.4.1"), code = Object.fromEntries(["rules.js", "dev/release.mjs", "dev/eyes-hashes.mjs", "dev/leak-check.mjs"].map((p) => [p, at(p)]));
    for (const [name, files] of [["mk-research", { ...code, "index.html": old.index, "version.js": old.version, "sw.js": old.sw }], ["mk-research-data", { "manifest.json": "{}", "eyes/index.html": HEAVY }]]) {
      const dir = join(made, name); mkdirSync(dir); git(dir, "init", "-q", "-b", "main"); put(dir, files); git(made, "clone", "-q", "--bare", name, name + ".git"); git(dir, "remote", "add", "origin", `../${name}.git`); git(dir, "fetch", "-q", "origin");
    }
    const now = app([OLD], "1.5.0"); put(join(made, "mk-research"), { "version.js": now.version, "sw.js": now.sw });
    writeFileSync(join(made, "new.html"), NEW); writeFileSync(join(made, "old.html"), OLD);
  }
  const top = mkdtempSync(join(tmpdir(), "mkr-release-")); t.after(() => rmSync(top, { recursive: true, force: true, maxRetries: 5 })); cpSync(made, top, { recursive: true });
  const file = (p) => readFileSync(join(top, "mk-research", p), "utf8"), before = file("index.html") + file("version.js") + file("sw.js");
  return { top, file, app: join(top, "mk-research"), data: join(top, "mk-research-data"),
    run: (...a) => { const r = spawnSync(process.execPath, [join(top, "mk-research", "dev", "release.mjs"), join(top, "new.html"), ...a], { encoding: "utf8" }); return r.stdout + r.stderr; },
    /** From another PC, and this one has not heard of it. */
    online: (name, files, gone = []) => { const other = join(top, "other-" + name); git(top, "clone", "-q", name + ".git", other); if (gone.length) git(other, "rm", "-q", ...gone); put(other, files); git(other, "push", "-q", "origin", "main"); },
    untouched: () => file("index.html") + file("version.js") + file("sw.js") === before };
}
test("the command asks GitHub itself: a release from another PC stops it, and after the pull it takes the next number", (t) => {
  const c = copies(t), theirs = app([OLD], "1.5.0");
  assert.match(c.run("--dry"), /^WOULD BE  app 1\.5\.0 \(live[^)]*1\.4\.1\)/);
  c.online("mk-research", { "version.js": theirs.version, "sw.js": theirs.sw });
  assert.match(c.run(), /^NO  the app .*pull it first/); assert.ok(c.untouched());
  git(c.app, "merge", "-q", "-X", "ours", "origin/main");
  assert.match(c.run("--dry"), /^WOULD BE  app 1\.5\.1 \(live[^)]*1\.5\.0\)/, "1.5.0 again would reach no phone");
});
test("no internet: it stops and changes nothing", (t) => {
  for (const name of ["mk-research", "mk-research-data"]) { const c = copies(t); renameSync(join(c.top, name + ".git"), join(c.top, "gone.git")); assert.match(c.run(), new RegExp(`^NO  the ${name.endsWith("data") ? "data" : "app"} could not be fetched`)); assert.ok(c.untouched()); }
});
test("data that went out from another PC stops it: the page that is live now would not be named", (t) => {
  const c = copies(t), third = frontPage({ code: "\n  window.third = 1;" }); c.online("mk-research-data", { "eyes/index.html": third });
  assert.match(c.run(), /^NO  the data .*pull it first/); assert.ok(c.untouched());
});
test("without a live page it stops, unless somebody names one", async (t) => {
  const c = copies(t); c.online("mk-research-data", {}, ["eyes/index.html"]); git(c.data, "pull", "-q", "origin", "main");
  assert.match(c.run(), /^NO  no live page/); assert.ok(c.untouched());
  assert.match(c.run("--before", join(c.top, "old.html"), "--dry"), /^WOULD BE  app 1\.5\.0/);
});
test("it names the page that is online, not one that lies here and never went out", async (t) => {
  const c = copies(t), third = frontPage({ code: "\n  window.third = 1;" }); put(c.data, { "eyes/index.html": third });
  assert.match(c.run(), /^WRITTEN  app 1\.5\.0 [\s\S]*\nPASS /);
  const csp = cspOf(c.file("index.html")); for (const [p, yes] of [[NEW, true], [HEAVY, true], [third, false]]) assert.equal(await cspNames(csp, p), yes);
});
