// Dev only: the front page inside the app, with an invented page and an invented research (dev/stand-in.mjs). Three walks run
// side by side, each against its own mock API: about a minute. On a busy PC it takes longer and says the same: what has to come
// is looked for until it is there (soon), for at most WAIT; what must not come is looked at once, after the thing that would bring it.
//   node dev/eyes-look.mjs [picture folder] [--only <part of a walk's name>]        (ENGINE=webkit for Safari's engine)
import * as engines from "playwright";
import { mkdirSync } from "node:fs";
import { start } from "./mock-api.mjs";
import { FRONT, GUESS, REPORT, frontPage, research, shell } from "./stand-in.mjs";

const args = process.argv.slice(2), only = args.includes("--only") ? args[args.indexOf("--only") + 1] : "";
const out = args[0] && !args[0].startsWith("--") ? args[0] : "";
if (out) mkdirSync(out, { recursive: true });
const browser = await engines[process.env.ENGINE || "chromium"].launch();
const WAIT = 60000, SIDE = 3, sleep = (ms) => new Promise((go) => setTimeout(go, ms));
let bad = 0, running = 0;

const TODAY = frontPage(), NEXT_NIGHT = frontPage({ day: "The second day" }), OTHER_PAGE = frontPage({ day: "A day of another version", code: "\n  window.other = 1;" });
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true };

/** One walk: its own API and app files, its own phone, its own lines. */
async function walk(name, fn) {
  if (only && !name.includes(only)) return;
  while (running >= SIDE) await sleep(100);
  running++;
  const lines = [], s = await start({ port: 0, data: "none" }), base = `http://127.0.0.1:${s.port}`, open = [];
  const ok = (n, v, d = "") => { lines.push(`${v ? "PASS" : "FAIL"}  ${name}: ${n}${d !== "" ? `  (${d})` : ""}`); if (!v) bad++; };
  /** Has to come: looked for until it is there. */
  const soon = async (n, fn, d = "") => { let v = false; for (const end = Date.now() + WAIT; !v && Date.now() < end;) { v = await fn().catch(() => false); if (!v) await sleep(150); } ok(n, v, typeof d === "function" ? await d().catch(() => "") : d); };
  const w = {
    s, base, ok, soon,
    serve: (o) => { s.cfg.over = research(o); },
    release: (pages, version) => { s.cfg.shell = shell(pages, version); },
    async phone({ ctx: o = PHONE, before = null, hash = "", key = true } = {}) {
      const ctx = await browser.newContext(o); open.push(ctx); ctx.setDefaultTimeout(WAIT);
      await ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, "clipboard", { configurable: true, get() { return { readText: async () => "test-token" }; } }); });
      if (before) await ctx.addInitScript(before);
      const page = await ctx.newPage(), said = [];
      page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") said.push(m.text().slice(0, 200)); });
      page.on("pageerror", (e) => said.push("page: " + e.message));
      await page.goto(`${base}/?api=${base}${hash}`);
      if (key) { await page.waitForSelector(".open-now"); await page.click('[data-act="paste-key"]'); await up(page); await page.waitForFunction(() => navigator.serviceWorker.controller); await page.waitForFunction(() => !document.querySelector("#toast.on")); }
      return { ctx, page, said, real: () => said.filter((x) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(x)) };
    },
    /** Internet is back: the app asks for new data. Waits until the new front page has been read, whatever the app does with it. */
    async arrive(page, path = FRONT) {
      s.cfg.hits.length = 0;
      await page.evaluate(() => dispatchEvent(new Event("online")));
      for (const end = Date.now() + WAIT; Date.now() < end && !s.cfg.hits.some((h) => h.endsWith(path));) await page.waitForTimeout(100);
      await page.waitForTimeout(900);
      return s.cfg.hits.some((h) => h.endsWith(path));
    },
    shot: (page, n) => (out ? page.screenshot({ path: `${out}/${n}.jpg`, quality: 84, type: "jpeg" }).catch(() => console.log(`no picture: ${n}`)) : null),
  };
  try { await fn(w); } catch (e) { ok("runs to its end", false, e.message.split("\n")[0]); }
  for (const c of open) await c.close();
  await s.close();
  running--;
  console.log(lines.join("\n"));
}
const up = (page) => page.waitForSelector(".eyes-root iframe, .pcard, .needs-version");
const inside = async (page) => { const f = await (await page.waitForSelector(".eyes-root iframe")).contentFrame(); await f.waitForFunction(() => window.standIn && document.getElementById("day").textContent); return f; };
/** What is on the screen: the day of the front page, the reports, the word about another version, or a dead frame. */
async function seen(page) {
  if (await page.$(".needs-version")) return "needs another version";
  if (!(await page.$(".eyes-root iframe"))) return (await page.$(".pcard")) ? "reports" : "nothing";
  return inside(page).then((f) => f.textContent("#day")).catch(() => "dead frame");
}
const reopen = async (w, page, hash = "") => { await page.goto("about:blank"); await page.goto(`${w.base}/?api=${w.base}${hash}`); await up(page); await page.waitForTimeout(1200); };
const hashOf = (page) => page.evaluate(() => location.hash);
const textOf = (page, sel) => page.textContent(sel, { timeout: 500 }).catch(() => "");
const until = (page, fn, arg, ms = WAIT) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
const letters = (where) => where.evaluate(async () => { const all = [...document.fonts]; await Promise.all(all.map((f) => f.load().catch(() => {}))); return all.map((f) => f.status).join(); });

const looks = [["phone", 390, 844, true], ["small", 360, 740, true], ["land", 844, 390, true], ["wide", 1440, 900, false]].map(([name, width, height, touch]) => walk(`the page, ${name}`, async (w) => {
  w.serve(); w.release([TODAY]);
  const { ctx, page, real } = await w.phone({ ctx: { viewport: { width, height }, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch } });
  let f = await inside(page);
  await w.shot(page, `${name}-1-front`);
  w.ok("runs in the frame", (await f.textContent("#day")) === "The first day");
  w.ok("fills the screen", await page.evaluate(() => { const r = document.querySelector(".eyes-root iframe").getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight; }));
  w.ok("cannot reach the key or the app", await f.evaluate(() => { let a = false, b = false; try { localStorage.length; } catch { a = true; } try { void parent.document.title; } catch { b = true; } return a && b; }));
  w.ok("Ask leads to Claude", await f.evaluate(() => { const l = document.getElementById("ask"); return l.href.startsWith("https://claude.ai/artifact/") && l.target === "_blank"; }));
  w.ok("its own letters load", (await letters(f)) === "loaded", await letters(f));
  await f.click("#reportsBtn");
  await page.waitForSelector(".pcard");
  w.ok("Reports opens the reports", (await hashOf(page)) === "#/reports" && !(await page.$(".eyes-root")));
  w.ok("is not listed as a report", (await page.locator(".pcard").count()) === 2 && !(await page.$('.pcard[href="#/p/eyes"]')));
  w.ok("the app's own letters load", /^(loaded,?)+$/.test(await letters(page)), await letters(page));
  await w.shot(page, `${name}-2-reports`);
  await page.goBack();
  await w.soon("back returns to it", async () => (await seen(page)) === "The first day");
  await ctx.setOffline(true);
  await page.reload();
  f = await inside(page);
  w.ok("opens without internet", (await f.textContent("#day")) === "The first day");
  w.ok("console clean", real().length === 0, real()[0] || "");
}));

const walks = [
  walk("a new morning while he types", async (w) => {
    w.serve(); w.release([TODAY]);
    const { page, real } = await w.phone();
    let f = await inside(page);
    await f.fill("#typed", "how many lamps");
    w.serve({ front: NEXT_NIGHT });
    w.ok("arrives", await w.arrive(page));
    await w.soon("one button offers it", async () => (await textOf(page, "#morning")) === "New morning: tap to open", () => textOf(page, "#morning"));
    w.ok("the page he is in stays, with what he typed", (await seen(page)) === "The first day" && (await f.inputValue("#typed").catch(() => "")) === "how many lamps", await seen(page));
    w.ok("no word beside the button", !(await page.$("#toast.on")), await textOf(page, "#toast.on"));
    w.ok("the button can be reached and stands inside the screen", await page.evaluate(() => { const b = document.getElementById("morning"), r = b?.getBoundingClientRect(); return !!r && r.top >= 0 && r.left >= 0 && r.right <= innerWidth && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b; }));
    await w.shot(page, "walk-new-morning");
    w.serve({ front: NEXT_NIGHT, n: 2 });
    await w.arrive(page, REPORT);
    await w.soon("new numbers in a report are named, the page still stays", async () => (await textOf(page, "#toast.on")) === "New data: Tides" && (await seen(page)) === "The first day", await textOf(page, "#toast"));
    if (await page.$("#morning")) await page.click("#morning");
    await w.soon("his tap opens it", async () => (await seen(page)) === "The second day" && !(await page.$("#morning")), () => seen(page));
    w.serve({ front: TODAY, n: 2 });
    await w.arrive(page);
    f = await inside(page);
    await f.click("#reportsBtn");
    await page.waitForSelector(".pcard");
    w.ok("in the reports the button is gone", !(await page.$("#morning")));
    await page.goBack();
    await w.soon("and the way back leads to the new morning", async () => (await seen(page)) === "The first day", await seen(page));
    w.ok("console clean", real().length === 0, real()[0] || "");
  }),
  walk("a page of a newer app while he reads", async (w) => {
    w.serve(); w.release([TODAY]);
    const { page, real } = await w.phone();
    await (await inside(page)).fill("#typed", "still here");
    w.serve({ front: OTHER_PAGE });
    w.ok("arrives", await w.arrive(page));
    w.ok("the page he is in stays", (await seen(page)) === "The first day", await seen(page));
    w.ok("nothing is offered that cannot run", !(await page.$("#morning")) && !(await page.$("#update")));
    w.release([OTHER_PAGE], "99.0.0");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    w.ok("the new version comes: one button", await until(page, () => document.querySelector("#update")?.textContent === "New version: tap to reload"));
    await w.soon("and a word that the morning needs it", async () => /new morning needs the new version/i.test(await textOf(page, "#toast.on")), await textOf(page, "#toast"));
    w.ok("what he typed is still there", (await (await inside(page)).inputValue("#typed")) === "still here");
    await w.shot(page, "walk-newer-page-offered");
    await Promise.all([page.waitForEvent("load"), page.click("#update")]);
    await w.soon("his tap opens the new morning", async () => (await seen(page)) === "A day of another version", await seen(page));
    w.ok("nothing was blocked", real().length === 0, real()[0] || "");
  }),
  walk("a page of a newer app and none on the screen", async (w) => {
    w.serve({ front: OTHER_PAGE }); w.release([TODAY]);
    const { ctx, page, real } = await w.phone();
    await until(page, () => /way/i.test(document.querySelector(".needs-version")?.textContent || ""));
    await w.soon("he is told, never sent into the reports", async () => (await seen(page)) === "needs another version" && (await hashOf(page)) !== "#/reports", `${await seen(page)} ${await hashOf(page)}`);
    await w.soon("not out yet: it says so and can look again", async () => /on its way/.test(await textOf(page, ".needs-version")) && !!(await page.$('.needs-version [data-act="look-again"]')), await textOf(page, ".needs-version"));
    await w.shot(page, "walk-not-out-yet");
    await ctx.setOffline(true);
    await reopen(w, page);
    await w.soon("without internet: it says what it needs, and the reports are one tap away", async () => /internet/.test(await textOf(page, ".needs-version")) && !!(await page.$('.needs-version a[href="#/reports"]')) && /^Offline/.test(await textOf(page, ".top [data-chip] span")), await textOf(page, ".needs-version"));
    await w.shot(page, "walk-needs-internet");
    await ctx.setOffline(false);
    w.release([OTHER_PAGE], "99.0.0");
    await page.evaluate(() => dispatchEvent(new Event("online")));
    w.ok("the new version is there: Tap New version", await until(page, () => /Tap New version/.test(document.querySelector(".needs-version")?.textContent || "")), await textOf(page, ".needs-version"));
    w.ok("one button for it, not two", (await page.locator('[data-act="reload-new"]:visible').count()) === 1, await page.locator('[data-act="reload-new"]:visible').count());
    await w.shot(page, "walk-tap-new-version");
    await page.evaluate(() => { location.hash = "#/settings"; });
    await page.waitForSelector(".settings");
    await w.soon("in Settings the button stands at the top instead", async () => (await page.locator('#update:visible').count()) === 1);
    await page.evaluate(() => { location.hash = "#/"; });
    await page.waitForSelector(".needs-version");
    await page.waitForTimeout(400);
    await w.soon("and back on the front again only once", async () => (await page.locator('[data-act="reload-new"]:visible').count()) === 1, await page.locator('[data-act="reload-new"]:visible').count());
    if (await page.$('.needs-version [data-act="reload-new"]')) await Promise.all([page.waitForEvent("load"), page.click('.needs-version [data-act="reload-new"]')]);
    await w.soon("his tap opens the morning", async () => (await seen(page)) === "A day of another version", await seen(page));
    w.ok("nothing was blocked", real().length === 0, real()[0] || "");
  }),
  walk("yesterday's page under a newer app", async (w) => {
    w.serve({ front: OTHER_PAGE }); w.release([TODAY]);
    const { page } = await w.phone();
    w.s.cfg.fail = { path: "manifest.json", status: 401 };
    await reopen(w, page);
    await w.soon("a refused key: the key card stands there", async () => !!(await page.$('.banner.bad [data-act="paste-key"]')) && (await hashOf(page)) !== "#/reports", await seen(page));
    await w.soon("and the words name the key, no version that may never come", async () => /waits for a new key/.test(await textOf(page, ".needs-version")), await textOf(page, ".needs-version"));
    await w.shot(page, "walk-refused-key");
    w.s.cfg.fail = null;
    w.serve();
    await reopen(w, page);
    await w.soon("today's page arrives: it opens by itself", async () => (await seen(page)) === "The first day", await seen(page));
  }),
  walk("his key ends while the front page is on the screen", async (w) => {
    w.serve(); w.release([TODAY]);
    const { page, real } = await w.phone({ ctx: { ...PHONE, viewport: { width: 360, height: 740 } } }), says = () => textOf(page, "#key"), WORDS = "Your key has ended: tap for Settings";
    let f = await inside(page);
    await f.fill("#typed", "how many lamps");
    w.ok("with a good key nothing is said", !(await page.$("#key")));
    w.s.cfg.fail = { path: "manifest.json", status: 401 };
    await page.evaluate(() => dispatchEvent(new Event("online")));
    w.ok("one button says it", await until(page, (x) => document.querySelector("#key")?.textContent === x, WORDS), await says());
    w.ok("the page he is in stays, with what he typed", (await seen(page)) === "The first day" && (await f.inputValue("#typed").catch(() => "")) === "how many lamps", await seen(page));
    w.ok("the button can be reached and stands inside the screen", await page.evaluate(() => { const b = document.getElementById("key"), r = b?.getBoundingClientRect(); return !!r && r.top >= 0 && r.left >= 0 && r.right <= innerWidth && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b; }));
    await w.shot(page, "walk-key-ended");
    await f.click("#reportsBtn");
    await page.waitForSelector(".pcard");
    await w.soon("in the reports the key card says it, not the button", async () => !(await page.$("#key")) && !!(await page.$('.banner.bad [data-act="paste-key"]')));
    await page.goBack();
    await inside(page);
    await w.soon("back on the front page the button is there again", async () => (await says()) === WORDS, await says());
    if (await page.$("#key")) await page.click("#key");
    await w.soon("his tap leads to Settings and its key card, and the button is gone", async () => (await hashOf(page)) === "#/settings" && !!(await page.$('.settings')) && !!(await page.$('.banner.bad [data-act="paste-key"]')) && !(await page.$("#key")), await hashOf(page));
    w.s.cfg.fail = null;
    if (await page.$('.banner.bad [data-act="paste-key"]')) await page.click('.banner.bad [data-act="paste-key"]');
    await w.soon("with a new key the front page opens, and nothing is said", async () => (await seen(page)) === "The first day" && !(await page.$("#key")), await seen(page));
    w.ok("console clean", real().length === 0, real()[0] || "");
  }),
  walk("the first start after 1.4.1, which left him in the reports", async (w) => {
    w.serve(); w.release([TODAY]);
    const { page } = await w.phone();
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (!/^mkr\.(token|etag|checked)/.test(k)) localStorage.removeItem(k); });
    await reopen(w, page, "#/reports");
    await w.soon("shows the morning", async () => (await seen(page)) === "The first day", await seen(page));
    await reopen(w, page, "#/reports");
    await w.soon("the next time the reports open where he asked for them", async () => (await seen(page)) === "reports", await seen(page));
  }),
  walk("the release: the app first, the data after it", async (w) => {
    w.serve(); w.release([TODAY]);
    const { page, real } = await w.phone();
    w.release([OTHER_PAGE, TODAY], "99.0.0");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForSelector("#update");
    await Promise.all([page.waitForEvent("load"), page.click("#update")]);
    await w.soon("the new app still runs yesterday's page", async () => (await seen(page)) === "The first day", await seen(page));
    w.serve({ front: OTHER_PAGE });
    await w.arrive(page);
    await w.soon("then the new page is offered", async () => !!(await page.$("#morning")) && (await seen(page)) === "The first day", await seen(page));
    if (await page.$("#morning")) await page.click("#morning");
    await w.soon("and opens", async () => (await seen(page)) === "A day of another version", await seen(page));
    w.ok("nothing was blocked", real().length === 0, real()[0] || "");
  }),
  walk("he reads a report while new data arrives", async (w) => {
    w.serve(); w.release([TODAY]);
    const { page } = await w.phone();
    await page.evaluate(() => { location.hash = "#/p/tides"; });
    await page.waitForSelector("#view .gen");
    await page.waitForTimeout(500);
    const from = await page.evaluate(() => { document.querySelector("#view").firstElementChild.dataset.mark = "1"; scrollTo(0, 500); return scrollY; });
    const still = () => page.evaluate(() => ({ same: !!document.querySelector("[data-mark]"), y: scrollY }));
    w.serve({ front: NEXT_NIGHT });
    w.ok("a new front page arrives", await w.arrive(page));
    await w.soon("and he hears of it", async () => (await textOf(page, "#toast.on")) === "New data: Now", await textOf(page, "#toast"));
    const now = await still();
    w.ok("the report stays where he was", from > 0 && now.same && now.y === from, `${from} -> ${now.y}`);
    w.serve({ front: NEXT_NIGHT, n: 2 });
    await w.arrive(page, REPORT);
    await w.soon("new data of this report builds it again", async () => !(await still()).same);
  }),
  walk("what he marks", async (w) => {
    w.serve(); w.release([TODAY]);
    const { page, real } = await w.phone(), kept = () => page.evaluate(() => JSON.parse(localStorage.getItem("mkr-kept") || "null"));
    let f = await inside(page);
    await f.click("#arabic"); await f.click("#guess"); await page.waitForTimeout(400);
    await w.soon("is kept by the app", async () => (await kept())?.[GUESS]?.value === 12, JSON.stringify(await kept()));
    await w.soon("one answer to every word: one listener", async () => await f.evaluate(() => window.standIn.count.answers === 1 && window.standIn.count.done === 2), JSON.stringify(await f.evaluate(() => window.standIn.count)));
    w.ok("nobody carries it to the night, and the page knows", (await f.evaluate(() => window.standIn.count.night)) === false);
    await page.close({ runBeforeUnload: false });
    const again = await page.context().newPage();
    await again.goto(`${w.base}/?api=${w.base}`);
    f = await inside(again); await again.waitForTimeout(400);
    await w.soon("closed and opened again: Arabic, and not asked again", async () => await f.evaluate(() => document.documentElement.lang === "ar" && document.getElementById("guess").hidden && document.getElementById("guessed").textContent === "You said 12."));
    for (let i = 0; i < 3; i++) { await f.click("#reportsBtn"); await again.waitForSelector(".pcard"); await again.goBack(); f = await inside(again); }
    await again.waitForTimeout(300);
    w.ok("after three ways out and back there is still one listener", await f.evaluate(async () => { const c = window.standIn.count; const yes = await Promise.race([window.standIn.keep("mine/m-keep-lamps", { kind: "keep" }), new Promise((ok) => setTimeout(ok, 2000))]); await new Promise((ok) => setTimeout(ok, 200)); return yes === true && c.answers === 1 && c.done === 1; }), JSON.stringify(await f.evaluate(() => window.standIn.count)));
    w.ok("a place that is none of his is refused", (await f.evaluate(() => Promise.race([window.standIn.keep("rows/r-lamps", { a: 1 }), new Promise((ok) => setTimeout(() => ok("no answer"), 2000))]))) === false);
    await again.evaluate(() => { location.hash = "#/settings"; });
    await again.waitForSelector('[data-act="forget"]');
    w.ok("Settings says that Forget key takes his marks too", /marked/.test(await textOf(again, ".settings")), await textOf(again, ".settings .card:nth-child(2) .sub"));
    await w.shot(again, "walk-settings");
    await again.click('[data-act="forget"]');
    w.ok("one tap forgets nothing", (await again.evaluate(() => localStorage.getItem("mkr-kept"))) !== null);
    await again.click('[data-act="forget"]');
    await again.waitForSelector(".unlock");
    await again.waitForTimeout(400);
    await w.soon("Forget key: nothing he marked stays on the phone", async () => await again.evaluate(() => localStorage.getItem("mkr-kept") === null && localStorage.getItem("mkr.token") === null));
    await again.click('[data-act="paste-key"]');
    f = await inside(again); await again.waitForTimeout(400);
    await w.soon("and with a new key the page begins anew", async () => await f.evaluate(() => document.documentElement.lang === "en" && !document.getElementById("guess").hidden));
    w.ok("console clean", real().length === 0, real()[0] || "");
  }),
  walk("an old key that this app refuses", async (w) => {
    w.serve(); w.release([TODAY]);
    const { page } = await w.phone({ key: false, before: () => { try { if (!sessionStorage.getItem("set")) { sessionStorage.setItem("set", "1"); localStorage.setItem("mkr.token", "ghp_" + "Ab12".repeat(9)); localStorage.setItem("mkr-kept", '{"page/memo":{"lang":"ar"}}'); } } catch { /* the frame itself */ } } });
    await page.waitForSelector(".unlock");
    w.ok("goes by itself, and his marks stay: he did not ask to forget them", await page.evaluate(() => localStorage.getItem("mkr.token") === null && localStorage.getItem("mkr-kept") !== null));
  }),
];
await Promise.all([...looks, ...walks]);
await browser.close();
console.log(bad ? `${bad} failed` : "all passed");
process.exitCode = bad ? 1 : 0;
