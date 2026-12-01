// Dev only: quick look at one route. node dev/smoke.mjs [hash] [width] [height] [out.png] [scheme]
import { chromium } from "playwright";
import { start } from "./mock-api.mjs";
import { mkdirSync } from "node:fs";

const [hash = "#/", w = "390", h = "844", out = "shots/smoke.png", scheme = "dark"] = process.argv.slice(2);
mkdirSync(new URL("./shots/", import.meta.url), { recursive: true });
const s = await start({ port: 0 });
const base = `http://127.0.0.1:${s.port}`;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2, isMobile: +w < 700, hasTouch: +w < 700, colorScheme: scheme });
await ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, "clipboard", { configurable: true, get() { return { readText: async () => "test-token" }; } }); });
const page = await ctx.newPage();
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log("console", m.type(), m.text()); });
page.on("pageerror", (e) => console.log("pageerror", e.message)); page.on("console", (m) => console.log("c", m.type(), m.text().slice(0,200)));
await page.goto(`${base}/?api=${base}`);
await page.click('[data-act="paste-key"]');
await page.waitForSelector(".pcard", { timeout: 15000 });
if (hash !== "#/") { await page.evaluate((x) => { location.hash = x; }, hash); }
await page.waitForTimeout(1200); console.log("hash", await page.evaluate(() => location.hash), await page.evaluate(() => document.querySelector("h1")?.textContent));
await page.screenshot({ path: new URL(out, import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1") });
console.log("ok", await page.title());
await browser.close();
await s.close();
