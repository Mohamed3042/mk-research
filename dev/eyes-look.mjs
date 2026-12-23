// Dev only: the front page inside the app, on phones and a wide screen, against the mock API.
//   node dev/eyes-look.mjs [data folder] [picture folder]        (ENGINE=webkit for Safari's engine)
import * as engines from "playwright";
import { start } from "./mock-api.mjs";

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
await browser.close();
await s.close();
process.exitCode = bad ? 1 : 0;
