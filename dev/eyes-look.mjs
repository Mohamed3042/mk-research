// Dev only: the front page inside the app, on phones and a wide screen, against the mock API.
//   node dev/eyes-look.mjs [data folder] [picture folder]        (ENGINE=webkit for Safari's engine)
import * as engines from "playwright";
import { start } from "./mock-api.mjs";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [data, out] = process.argv.slice(2);
const s = await start(data ? { port: 0, data } : { port: 0 });
const base = `http://127.0.0.1:${s.port}`;
const browser = await engines[process.env.ENGINE || "chromium"].launch();
let bad = 0;
const ok = (n, v, d = "") => { console.log(`${v ? "PASS" : "FAIL"}  ${n}${d ? "  (" + d + ")" : ""}`); if (!v) bad++; };
const shot = (page, name) => (out ? page.screenshot({ path: `${out}/${name}.jpg`, quality: 84, type: "jpeg" }) : null);

for (const [name, w, h, touch] of [["phone", 390, 844, true], ["small", 360, 740, true], ["land", 844, 390, true], ["wide", 1440, 900, false]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch });
  await ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, "clipboard", { configurable: true, get() { return { readText: async () => "test-token" }; } }); });
  const page = await ctx.newPage();
  const errs = [];
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errs.push(m.text().slice(0, 220)); });
  page.on("pageerror", (e) => errs.push("page: " + e.message));
  await page.goto(`${base}/?api=${base}`);
  await page.waitForSelector(".open-now");
  await shot(page, `${name}-0-key`);
  await page.click('[data-act="paste-key"]');
  await page.waitForSelector(".eyes-root iframe", { timeout: 15000 });
  const inFrame = async () => { const f = await (await page.$(".eyes-root iframe")).contentFrame(); await f.waitForSelector("#reportsBtn", { timeout: 8000 }); return f; };
  let f = await inFrame();
  await page.waitForTimeout(2500);
  await shot(page, `${name}-1-front`);
  ok(`${name}: the page runs in the frame`, await f.evaluate(() => !!window.MK && !document.getElementById("sc0").hidden));
  ok(`${name}: the frame cannot reach the key or the app`, await f.evaluate(() => { let a = false, b = false; try { localStorage.length; } catch { a = true; } try { void parent.document.title; } catch { b = true; } return a && b; }));
  await f.evaluate(() => window.MK.nav.go(5));
  await page.waitForTimeout(2200);
  ok(`${name}: Ask leads to Claude`, await f.evaluate(() => { const l = document.querySelector(".s6-out"); return !!l && l.href.startsWith("https://claude.ai/artifact/") && l.target === "_blank" && l.getBoundingClientRect().width > 100; }));
  await shot(page, `${name}-2-ask`);
  await f.click("#reportsBtn");
  await page.waitForSelector(".pcard", { timeout: 5000 });
  ok(`${name}: Reports opens the reports`, (await page.evaluate(() => location.hash)) === "#/reports" && !(await page.$(".eyes-root")));
  ok(`${name}: the front page is not listed as a report`, !(await page.$('.pcard[href="#/p/eyes"]')));
  await page.waitForTimeout(500);
  await shot(page, `${name}-3-reports`);
  await page.goBack();
  await page.waitForSelector(".eyes-root iframe", { timeout: 5000 });
  await inFrame();
  ok(`${name}: back returns to the front page`, true);
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 8000 }).catch(() => {});
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector(".eyes-root iframe", { timeout: 8000 });
  f = await inFrame();
  ok(`${name}: opens without internet`, true);
  // "GPU stall due to ReadPixels" is the graphics driver talking about the headless browser's own copy of the
  // WebGL picture (the page never calls readPixels): a speed hint, not a fault of the page.
  const real = errs.filter((x) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource|GL Driver Message .*GPU stall due to ReadPixels/.test(x));
  ok(`${name}: console clean`, real.length === 0, real.join(" | "));
  await ctx.close();
}

// ---------- pages this shell does not know ----------
// The shell runs only the page whose scripts its CSP names. `strange` is the same page with one script changed: the next
// page on a phone that still has this shell, or yesterday's page on a phone whose shell is already the new one.
const PAGE = "eyes/index.html";
const read = (path) => readFileSync(join(s.cfg.data, path));
const live = read(PAGE).toString("utf8");
const strange = live.replace(/<\/script>(?![\s\S]*<\/script>)/i, () => "\n;window.changed = 1;\n</script>");
const nextNight = live + "<!-- the next night: other data, the same scripts -->";
/** The mock serves these files instead of the ones in the data folder, with a manifest that fits. */
function serve(files) {
  const m = JSON.parse(read("manifest.json"));
  s.cfg.over = {};
  for (const [path, text] of Object.entries(files)) {
    const body = Buffer.from(text), f = m.products.flatMap((p) => p.files).find((x) => x.path === path);
    f.sha256 = createHash("sha256").update(body).digest("hex");
    f.bytes = body.length;
    s.cfg.over[path] = body;
  }
  s.cfg.over["manifest.json"] = Buffer.from(JSON.stringify(m));
}
async function phone() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, "clipboard", { configurable: true, get() { return { readText: async () => "test-token" }; } }); });
  const page = await ctx.newPage();
  const blocked = [];
  page.on("console", (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) blocked.push(m.text().slice(0, 120)); });
  await page.goto(`${base}/?api=${base}`);
  await page.click('[data-act="paste-key"]');
  await page.waitForSelector(".eyes-root iframe, .pcard", { timeout: 15000 });
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 8000 });
  await page.waitForTimeout(4500); // the "Key saved" toast is gone
  return { ctx, page, blocked };
}
/** Internet is back: the app looks for new data and says that it came. */
async function arrive(page) {
  await page.evaluate(() => dispatchEvent(new Event("online")));
  const came = await page.waitForSelector("#toast.on", { timeout: 15000 }).then(() => true, () => false);
  await page.waitForTimeout(1200);
  return came && /New data/.test(await page.textContent("#toast"));
}
/** What is on the screen: the front page and alive, a dead frame, or the reports. */
async function seen(page) {
  const frame = await page.$(".eyes-root iframe");
  if (!frame) return (await page.$(".pcard")) ? "reports" : "nothing";
  const f = await frame.contentFrame();
  const alive = await f.waitForFunction(() => window.MK && document.getElementById("reportsBtn")?.getBoundingClientRect().width > 0, null, { timeout: 5000 }).then(() => true, () => false);
  return alive ? ((await f.evaluate(() => window.mark === 1)) ? "same page" : "front page") : "dead frame";
}
const reopen = async (page) => { await page.goto("about:blank"); await page.goto(`${base}/?api=${base}`); await page.waitForSelector(".eyes-root iframe, .pcard", { timeout: 15000 }); await page.waitForTimeout(1500); };

{ // a page with a changed script arrives while this shell shows the old one
  serve({ [PAGE]: live });
  const { ctx, page, blocked } = await phone();
  await (await (await page.$(".eyes-root iframe")).contentFrame()).evaluate(() => { window.mark = 1; });
  serve({ [PAGE]: strange });
  ok("a page with a changed script arrives", await arrive(page));
  let now = await seen(page);
  await shot(page, "walk-1-page-from-tomorrow");
  ok("  the page he is in stays", now === "same page", now);
  await page.evaluate(() => { location.hash = "#/reports"; });
  await page.waitForSelector(".pcard");
  await page.evaluate(() => { location.hash = "#/"; });
  await page.waitForTimeout(1500);
  now = await seen(page);
  ok("  Now, with no page to keep, leads to Reports", now === "reports" && (await page.evaluate(() => location.hash)) === "#/reports", now);
  ok("  nothing was blocked", blocked.length === 0, blocked[0]);
  await ctx.close();
}
{ // yesterday's page is still stored under the new shell
  serve({ [PAGE]: strange });
  const { ctx, page, blocked } = await phone();
  await ctx.setOffline(true);
  await reopen(page);
  let now = await seen(page);
  await shot(page, "walk-2-page-from-yesterday-offline");
  ok("yesterday's page under a new shell, no internet: Reports", now === "reports" && /^Offline/.test(await page.textContent(".top [data-chip] span").catch(() => "")), now);
  await ctx.setOffline(false);
  s.cfg.fail = { path: "manifest.json", status: 401 };
  await reopen(page);
  now = await seen(page);
  await shot(page, "walk-3-page-from-yesterday-refused-key");
  ok("  a refused key: Reports with the key card", now === "reports" && !!(await page.$('.banner.bad [data-act="paste-key"]')), now);
  ok("  nothing was blocked", blocked.length === 0, blocked[0]);
  s.cfg.fail = null;
  serve({ [PAGE]: live });
  await reopen(page);
  now = await seen(page);
  ok("  today's page arrives: it opens by itself", now === "front page", now);
  await ctx.close();
}
{ // he reads a report while new data arrives
  serve({ [PAGE]: live });
  const { ctx, page } = await phone();
  const { id, files } = JSON.parse(read("manifest.json")).products.find((p) => p.view !== "eyes");
  await page.evaluate((h) => { location.hash = h; }, `#/p/${id}`);
  await page.waitForSelector("#view > :not(.loading)", { timeout: 15000 });
  await page.waitForTimeout(800);
  const at = await page.evaluate(() => { document.querySelector("#view").firstElementChild.dataset.mark = "1"; scrollTo(0, 500); return scrollY; });
  const still = () => page.evaluate(() => ({ same: !!document.querySelector("[data-mark]"), y: scrollY }));
  serve({ [PAGE]: nextNight });
  ok("a new front page arrives while he reads a report", await arrive(page));
  let now = await still();
  ok("  the report stays where he was", at > 0 && now.same && now.y === at, `${at} -> ${now.y}${now.same ? "" : ", built again"}`);
  const own = files.find((f) => f.path.endsWith(".json")).path;
  serve({ [PAGE]: nextNight, [own]: read(own) + "\n" });
  ok("  new data of this report arrives", await arrive(page));
  now = await still();
  ok("  and the report is built again", !now.same);
  await ctx.close();
}
await browser.close();
await s.close();
process.exitCode = bad ? 1 : 0;
