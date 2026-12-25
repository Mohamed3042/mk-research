// Dev only: the real front page inside the app, filled with an invented night. The page is built elsewhere, so its folder is
// named by hand:
//   node dev/big-look.mjs <folder of the page: build-app.mjs, app/door.js, fixtures/dump.json> [picture folder]
// The page's own words are not looked at here. This is about the edge between the two: do the scripts and the letters run under
// the rules a release writes, is the door the page's own, word for word, does what he marks survive, and does a new morning wait.
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { start } from "./mock-api.mjs";
import { research, shell } from "./stand-in.mjs";
import { wrongWith } from "./release.mjs";

const [folder, out] = process.argv.slice(2);
if (!folder) { console.log("usage: node dev/big-look.mjs <folder of the page> [picture folder]"); process.exit(1); }
if (out) mkdirSync(out, { recursive: true });
const at = (p) => join(resolve(folder), p), text = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const WAIT = 60000; // what has to come may take its time on a busy PC
let bad = 0;
const ok = (n, v, d = "") => { console.log(`${v ? "PASS" : "FAIL"}  ${n}${d !== "" ? `  (${d})` : ""}`); if (!v) bad++; };
const shot = (page, n) => (out ? page.screenshot({ path: `${out}/${n}.jpg`, quality: 84, type: "jpeg" }) : null);

const fn = (s) => s.slice(s.indexOf("function mkrDoor")).trim();
ok("the door is the page's own, word for word", fn(text(at("app/door.js"))) === fn(text(new URL("../views/door.js", import.meta.url))));

const { makeApp } = await import(pathToFileURL(at("build-app.mjs")).href);
const night = JSON.parse(text(at("fixtures/dump.json"))), bare = makeApp({ dump: null }).html;
const filled = (dump) => bare.replace(/(<script type="application\/json" id="mkr-dump">)[\s\S]*?(<\/script>)/, (_, a, b) => a + JSON.stringify(dump).replace(/</g, "\\u003c") + b);
const first = filled(night), next = filled({ ...night, generatedAt: "2099-01-01T00:00:00Z" });
ok("the page may be released", wrongWith(first) === "", wrongWith(first) || `${(Buffer.byteLength(first) / 1e6).toFixed(2)} MB`);

const guesses = Object.values(night.docs).filter((d) => d.guess && d.scene === "shaft" && !night.docs[`mine/m-guess-${d.id}`]);
const day = night.docs["morning/today"].day, CLOCK = (from) => { const D = Date, real = D.now(), now = () => from + (D.now() - real); window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } }; };
/** The page's own buttons, links and fields that the offer at the top would lie on. */
const covered = async (page, f) => { const b = await page.locator("#offers").boundingBox(); return f.evaluate((o) => [...document.querySelectorAll("button, a, input, textarea")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.left < o.x + o.width && r.right > o.x && r.top < o.y + o.height && r.bottom > o.y; }).map((e) => e.id || e.dataset.k || e.textContent.trim().slice(0, 20)), b); };
const browser = await chromium.launch();
await Promise.all([["phone", 390, 844, true], ["land", 844, 390, true], ["wide", 1440, 900, false]].map(async ([name, width, height, touch]) => {
  const s = await start({ port: 0, data: "none" }), base = `http://127.0.0.1:${s.port}`;
  s.cfg.shell = shell([first]); s.cfg.over = research({ front: first });
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch }), said = [];
  await ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, "clipboard", { configurable: true, get() { return { readText: async () => "test-token", writeText: async () => {} }; } }); });
  await ctx.addInitScript(CLOCK, Date.parse(`${day}T03:41:00Z`));
  const open = async () => {
    const page = await ctx.newPage();
    page.on("console", (m) => { if (m.type() === "error" || /Content Security/i.test(m.text())) said.push(m.text().slice(0, 200)); }); page.on("pageerror", (e) => said.push("page: " + e.message));
    await page.goto(`${base}/?api=${base}`); return page;
  };
  const inside = async (page) => { const f = await (await page.waitForSelector(".eyes-root iframe", { timeout: WAIT })).contentFrame(); await f.waitForFunction(() => window.mkrApp && document.querySelector(".it.lit"), null, { timeout: WAIT }); return f; };
  const kept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("mkr-kept") || "{}"));
  try {
    let page = await open(); await page.click('[data-act="paste-key"]');
    let f = await inside(page); await page.waitForTimeout(2500); await shot(page, `big-${name}-1`);
    ok(`${name}: the page runs in the app`, await f.evaluate(() => document.querySelectorAll(".it.lit").length > 1));
    const l = await f.evaluate(async () => { const all = [...document.fonts]; await Promise.all(all.map((x) => x.load().catch(() => {}))); return all.map((x) => x.status); });
    ok(`${name}: its letters load`, l.length > 0 && l.every((x) => x === "loaded"), `${l.length} files`);
    ok(`${name}: the app keeps what he marks, so the page does not count from today`, (await f.evaluate(() => window.mkrApp.since)) === "");
    const id = guesses[0].id;
    await f.evaluate((x) => { location.hash = x; }, id); await page.waitForTimeout(4600); await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter"); await page.waitForTimeout(900);
    await f.evaluate(() => document.getElementById("langmark").click()); await page.waitForTimeout(500);
    const k = await kept(page); ok(`${name}: a guess and the language are kept`, k[`mine/m-guess-${id}`]?.kind === "guess" && JSON.stringify(k["page/memo"] || {}).includes("ar"), Object.keys(k).join(" "));
    await shot(page, `big-${name}-2-arabic`);
    await page.close(); page = await open(); f = await inside(page);
    ok(`${name}: opened again it is Arabic`, (await f.evaluate(() => document.documentElement.lang)) === "ar");
    s.cfg.fail = { path: "manifest.json", status: 401 }; await page.evaluate(() => dispatchEvent(new Event("online")));
    ok(`${name}: his key has ended: one button says it`, await page.waitForSelector("#key", { timeout: WAIT }).then(() => true, () => false));
    await page.waitForTimeout(1500); await shot(page, `big-${name}-5-key`);
    let hidden = await covered(page, f); ok(`${name}: and it covers no control of the first screen`, hidden.length === 0, hidden.join(", "));
    s.cfg.fail = null; s.cfg.over = research({ front: next }); await page.evaluate(() => dispatchEvent(new Event("online")));
    ok(`${name}: a new morning waits for his tap`, await page.waitForSelector("#morning", { timeout: WAIT }).then(() => true, () => false));
    await page.waitForTimeout(1500); await shot(page, `big-${name}-3-new-morning`);
    ok(`${name}: with a good key that word is gone`, !(await page.$("#key")));
    hidden = await covered(page, f); ok(`${name}: the button covers no control of the first screen`, hidden.length === 0, hidden.join(", "));
    await f.evaluate((x) => { location.hash = x; }, id); for (let i = 0; i < 100 && !(await f.locator("[data-k=truth].lit").count()); i++) await page.waitForTimeout(400);
    ok(`${name}: and does not ask that guess again`, (await f.locator("[data-k=letgo].lit").count()) === 0 && (await f.locator("[data-k=truth].lit").count()) === 1);
    await page.waitForTimeout(400); await shot(page, `big-${name}-4-inside`);
    hidden = await covered(page, f); ok(`${name}: nor of a thing`, hidden.length === 0, hidden.join(", "));
    ok(`${name}: and the page he is in stays`, (await f.evaluate(() => location.hash.slice(1))) === id);
    await page.evaluate(() => { document.querySelector(".eyes-root iframe").dataset.old = "1"; });
    await page.click("#morning"); await page.waitForSelector(".eyes-root iframe:not([data-old])", { timeout: WAIT }); f = await inside(page); ok(`${name}: his tap opens it, still in Arabic`, (await f.evaluate(() => document.documentElement.lang)) === "ar" && !(await page.$("#morning")));
    await page.evaluate(() => { location.hash = "#/settings"; }); await page.waitForSelector('[data-act="forget"]'); await page.click('[data-act="forget"]'); await page.click('[data-act="forget"]'); await page.waitForSelector(".unlock"); await page.waitForTimeout(500);
    ok(`${name}: Forget key forgets what he marked`, await page.evaluate(() => localStorage.getItem("mkr-kept") === null));
    const real = said.filter((x) => !/GL Driver Message|status of 401/.test(x)); ok(`${name}: nothing blocked, console clean`, real.length === 0, real[0] || "");
  } catch (e) { ok(`${name}: runs to its end`, false, e.message.split("\n")[0]); }
  await ctx.close(); await s.close();
}));
await browser.close();
console.log(bad ? `${bad} failed` : "all passed");
process.exitCode = bad ? 1 : 0;
