// Dev only. End-to-end test of the shell against the mock API, Chromium, at 390x844 and 1280x800.
//   node dev/test.mjs [phone | desk | rest]     (needs dev/local.json: {"publisher": "<path to publish_research.py>"})
// Without a word everything runs, one after the other. The three parts share nothing (each has its own copy of the data and
// its own mock API), so they can run side by side: one process each, about two minutes instead of five.
// 1 unlock with test-token through a stubbed clipboard, 2 every view screenshotted to dev/shots/, 3 the range changes the
// period cards, 4 offline reload still shows data, 5 a changed source + publisher --no-push = toast and new value,
// 6 the period report printed to PDF, 7 no console errors and no request beyond this origin; plus a wrong key and an
// ending key. AI creators + market: every tab at both sizes, sort, filter, card, Tops platform/region, a test-only
// record with a javascript: URL (added to the temp copy of the data) that must render as text, and offline.
import { chromium } from "playwright";
import { start } from "./mock-api.mjs";
import { cpSync, rmSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const SHOTS = join(HERE, "shots");
const PART = process.argv[2] || "all";
if (!["all", "phone", "desk", "rest"].includes(PART)) { console.log("usage: node dev/test.mjs [phone | desk | rest]"); process.exit(1); }
const does = (part) => PART === "all" || PART === part;
const TMP = join(HERE, "tmp", `${PART}-${process.pid}`);   // of this run alone: the same part may run twice at the same time
process.on("exit", () => { try { rmSync(TMP, { recursive: true, force: true, maxRetries: 3 }); } catch { /* a file still held: the folder is never published */ } });
const local = JSON.parse(readFileSync(join(HERE, "local.json"), "utf8"));
const PUBLISHER = local.publisher;
const SRC_DATA = resolve(ROOT, "..", "mk-research-data");

const results = [];
let failed = 0;
function check(name, ok, detail = "") {
  results.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`);
  if (!ok) failed++;
  console.log(results[results.length - 1]);
}

mkdirSync(TMP, { recursive: true });
mkdirSync(SHOTS, { recursive: true });
cpSync(SRC_DATA, join(TMP, "data"), { recursive: true });
// here the reports are the home; the front page (view "eyes") has its own test, dev/eyes-look.mjs, run at the end
const FRONT = JSON.parse(readFileSync(join(TMP, "data/manifest.json"), "utf8"));
const hasFront = FRONT.products.some((p) => p.view === "eyes");
writeFileSync(join(TMP, "data/manifest.json"), JSON.stringify({ ...FRONT, products: FRONT.products.filter((p) => p.view !== "eyes") }));
const N_PRODUCTS = JSON.parse(readFileSync(join(TMP, "data/manifest.json"), "utf8")).products.length;

// a test-only record with unsafe links, added to the copy of the data (never to the real data): a javascript: URL
// must stay plain text, an https URL must become a link that opens outside
const TEST_NAME = "Zz test record (unsafe links)";
{
  const man = JSON.parse(readFileSync(join(TMP, "data/manifest.json"), "utf8"));
  const rel = "ai-market/items/creators.json";
  const f = man.products.find((p) => p.id === "ai-market")?.files.find((x) => x.path === rel);
  if (f) {
    const list = JSON.parse(readFileSync(join(TMP, "data", rel), "utf8"));
    list.push({ id: "zz-test-unsafe", name: TEST_NAME, tag: "Unverified", region: "World", country_short: "?", biggest_followers: null, verdict: "not_verified",
      url: "javascript:alert(1)", sources: ["javascript:alert(2)", "https://example.com/ok", "http://example.com/plain"],
      note: "Inline javascript:alert(3) stays text; https://example.com/inline becomes a link. <img src=x onerror=alert(4)>",
      platforms: [{ platform: "YouTube", followers: null, url: "javascript:alert(5)", tag: "Unverified" }] });
    const body = Buffer.from(JSON.stringify(list));
    writeFileSync(join(TMP, "data", rel), body);
    f.sha256 = createHash("sha256").update(body).digest("hex");
    f.bytes = body.length;
    writeFileSync(join(TMP, "data/manifest.json"), JSON.stringify(man));
  }
}

// shell version and service worker cache name must move together (quick, so every part looks)
const ver = readFileSync(join(ROOT, "version.js"), "utf8").match(/"([^"]+)"/)[1];
const sw = readFileSync(join(ROOT, "sw.js"), "utf8");
check("version.js and sw.js SHELL match", sw.includes(`"mkr-shell-v${ver}"`), ver);
check("sw.js precaches nothing from dev/", !/\.\/dev\//.test(sw));
check("sw.js: no refresh-behind, no skipWaiting on install, waits for the tap", !/c\.put\(/.test(sw) && !/\.then\(\(\) => self\.skipWaiting/.test(sw) && /skip-waiting/.test(sw));
const csp = readFileSync(join(ROOT, "index.html"), "utf8").match(/Content-Security-Policy" content="([^"]+)"/)?.[1] || "";
check("CSP has base-uri, form-action and object-src 'none'", ["base-uri 'none'", "form-action 'none'", "object-src 'none'"].every((x) => csp.includes(x)));
{ // a file the app loads and the worker does not keep would be missing offline
  const listed = new Set([...sw.matchAll(/"\.\/([^"]*)"/g)].map((m) => m[1]));
  const loaded = readdirSync(ROOT).filter((f) => f.endsWith(".js") && f !== "sw.js").concat(readdirSync(join(ROOT, "views")).map((f) => "views/" + f));
  check("sw.js keeps every script of the app", loaded.every((f) => listed.has(f)), loaded.filter((f) => !listed.has(f)).join(", "));
}

// pure rules (no browser)
if (does("rest")) {
  const R = await import(new URL("../rules.js", import.meta.url).href);
  const C = (st, o) => R.classify(st, o);
  check("classify: 401 = token; 403/404 on the manifest = access",
    C(401, {}) === "token" && C(403, { manifest: true }) === "access" && C(404, { manifest: true }) === "access");
  check("classify: 404/403 on a data file is not a key problem", C(404, { manifest: false }) === "file" && C(403, { manifest: false }) === "file" && C(401, { manifest: false }) === "token");
  check("classify: 429, or 403 with retry-after / remaining 0 = rate-limit",
    C(429, {}) === "rate-limit" && C(403, { remaining: "0", manifest: true }) === "rate-limit" && C(403, { retryAfter: "60", manifest: false }) === "rate-limit" && C(500, {}) === "github-unreachable");
  const fg = "github_pat_" + "A1b2C3".repeat(10);
  check("keys: fine-grained only (classic ghp_/gho_ refused, even in dev)",
    R.looksLikeKey(fg) && !R.looksLikeKey("ghp_" + "a".repeat(36)) && !R.looksLikeKey("gho_" + "a".repeat(36)) && !R.looksLikeKey("ghp_" + "a".repeat(36), true) && R.looksLikeKey("test-token", true) && !R.looksLikeKey("test-token"));
  check("keys: /user/repos must list mk-research-data only",
    R.onlyDataRepo([{ full_name: "Mohamed3042/mk-research-data" }]) && R.onlyDataRepo([]) && !R.onlyDataRepo([{ full_name: "Mohamed3042/mk-research-data" }, { full_name: "Mohamed3042/x" }]) && !R.onlyDataRepo(null));
  const now = Date.UTC(2027, 0, 1), savedAt = now - 350 * 864e5;
  const est = R.expiryWarning({ savedAt, now }), hdr = R.expiryWarning({ savedAt, header: now + 200 * 864e5, now });
  check("expiry: paste date + 366 days is the main path; a readable header refines it", est?.estimated === true && est.days === 16 && hdr === null && R.expiryWarning({ savedAt: now, now }) === null);
  const { hashesOf, withHashes } = await import("./eyes-hashes.mjs");
  const own = `<style>a{}</style>\r\n<script type="application/json">{"n":1}</script><script>\r\nlet a = "é";\r\n</script><script>b()</script>`;
  const names = withHashes("default-src 'self'; style-src 'self'; script-src 'self'", hashesOf(own));
  const runs = await Promise.all([own, own.replace(/\r/g, ""), own.replace('"n":1', '"n":2'), own.replace("b()", "c()"), own.replace("a{}", "b{}")].map((x) => R.cspNames(names, x)));
  check("a page runs here only if the CSP names every script and style (its data may change)", runs.join() === "true,true,true,false,false" && !(await R.cspNames("", own)), runs.join());
  check("presets: short labels", R.presets(2008, 2026).map((x) => x.label).join(" ") === "10–14 15–19 19–23 24–26 All");
}

// publisher unit tests (stdlib unittest beside publish_research.py)
if (does("rest")) {
  let out = "", ok = false;
  try { out = execFileSync("py", ["-I", "-B", join(dirname(PUBLISHER), "test_publish_research.py")], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); ok = true; }
  catch (e) { out = String(e.stderr || "") + String(e.stdout || ""); }
  check("publisher unit tests pass (inline restore, HTML allow-list, licence filter, push target)", ok, ok ? "" : out.slice(-300));
}

const mock = await start({ port: 0, data: join(TMP, "data") });
const BASE = `http://127.0.0.1:${mock.port}`;
const URL0 = `${BASE}/?api=${BASE}`;
const browser = await chromium.launch();

async function newCtx(vp, { clip = "test-token", scheme = "dark", ua = undefined, saved = null } = {}) {
  const phone = vp.width < 700;
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, colorScheme: scheme, userAgent: ua });
  ctx.setDefaultTimeout(90000); // on a busy PC a tap or a picture may take longer than half a minute
  // a key already on the phone (saved = { token, ageDays }): set once, before the app's first start
  if (saved) await ctx.addInitScript((sv) => {
    try {
      if (location.protocol !== "http:" || sessionStorage.getItem("t.preset")) return;
      sessionStorage.setItem("t.preset", "1");
      localStorage.setItem("mkr.token", sv.token);
      localStorage.setItem("mkr.tokenSavedAt", String(Date.now() - sv.ageDays * 864e5));
    } catch { /* a frame without storage */ }
  }, saved);
  await ctx.addInitScript((value) => {
    Object.defineProperty(Navigator.prototype, "clipboard", { configurable: true, get() { return { readText: async () => value }; } });
  }, clip);
  const log = { errors: [], requests: [] };
  ctx.on("request", (r) => log.requests.push(r.url()));
  ctx.on("page", (p) => {
    p.on("console", (m) => { if (m.type() === "error") log.errors.push(m.text()); });
    p.on("pageerror", (e) => log.errors.push("pageerror: " + e.message));
  });
  return { ctx, log };
}
const shot = (page, name, full = false) => page.screenshot({ path: join(SHOTS, name + ".png"), fullPage: full });
const go = async (page, hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(450); };
const tab = async (page, label) => { await page.locator(".seg", { hasText: label }).first().click(); await page.waitForTimeout(350); };
const closeSheet = async (page) => { await page.keyboard.press("Escape"); await page.waitForTimeout(300); };

async function flow(vp, tag) {
  const { ctx, log } = await newCtx(vp);
  const page = await ctx.newPage();
  await page.goto(URL0);
  await page.waitForSelector(".unlock");
  const href = await page.locator('a[data-act="get-key"]').first().getAttribute("href");
  check(`${tag}: Get key opens GitHub's prefilled token page`, /^https:\/\/github\.com\/settings\/personal-access-tokens\/new\?/.test(href) && href.includes("contents=read") && href.includes("target_name=Mohamed3042"));
  await shot(page, `${tag}-01-unlock`);
  // 1 unlock
  await page.click('button[data-act="paste-key"]');
  await page.waitForSelector(".pcard", { timeout: 20000 });
  check(`${tag}: unlock with test-token shows ${N_PRODUCTS} products`, (await page.locator(".pcard").count()) === N_PRODUCTS);
  await page.waitForTimeout(3800); // toast gone
  await shot(page, `${tag}-02-home`);
  const leg = await page.locator(".foot-note .legend-line").evaluate((e) => ({ h: e.getBoundingClientRect().height, t: e.textContent.replace(/\s+/g, " ").trim() }));
  check(`${tag}: home legend on one line, "Every number carries one." below`, leg.h < 30 && /C Confirmed · L Likely · U Unverified/.test(leg.t) && (await page.locator(".foot-note p").nth(1).textContent()) === "Every number carries one.", `${Math.round(leg.h)}px "${leg.t}"`);
  const chip = await page.locator(".chip-line span").first().textContent();
  check(`${tag}: header chip shows data date and last check`, /Data as of .* · checked/.test(chip) || vp.width >= 760, chip);

  // 2 + 3: Jobs
  await go(page, "#/p/jobs");
  await page.waitForSelector(".ccard");
  check(`${tag}: nine headline charts`, (await page.locator(".ccard").count()) === 9);
  const vw = vp.width;
  const boxes = await page.locator(".chips.presets .chip").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, e.textContent]; }));
  check(`${tag}: every range preset is on screen (All too)`, boxes.length === 5 && boxes.every(([l, r]) => l >= 0 && r <= vw) && boxes.some((b) => b[2] === "All"), boxes.map((b) => `${b[2]}@${Math.round(b[1])}`).join(" "));
  await page.locator(".chip", { hasText: "15–19" }).click();
  await page.waitForTimeout(400);
  await shot(page, `${tag}-10-jobs-charts`);
  const evs = page.locator("svg.chart .ev");
  if (await evs.count()) {
    await evs.first().click();
    await page.waitForSelector("#sheet.on");
    check(`${tag}: tapping an event marker opens the event card`, (await page.locator("#sheet .evcard").count()) >= 1);
    await shot(page, `${tag}-11-jobs-event-card`);
    await closeSheet(page);
  } else check(`${tag}: event markers drawn`, false);
  await tab(page, "Periods");
  const a = await page.locator(".period").first().innerText();
  await shot(page, `${tag}-12-jobs-periods`);
  await page.locator(".chip", { hasText: "24–" }).first().click();
  await page.waitForTimeout(400);
  const b = await page.locator(".period").first().innerText();
  check(`${tag}: changing the range changes the period cards`, a !== b && /start/i.test(b), `${a.replace(/\s+/g, " ").slice(36, 70)} -> ${b.replace(/\s+/g, " ").slice(36, 70)}`);
  // slider: drag the left thumb by keyboard (same events as a drag)
  const from = page.locator('.dual input[data-end="from"]');
  await from.focus();
  await page.keyboard.press("ArrowLeft");
  await from.dispatchEvent("change");
  await page.waitForTimeout(300);
  const label = await page.locator(".range-label").textContent();
  check(`${tag}: two-thumb slider moves the range`, /^2023/.test(label), label);
  await page.locator(".chip", { hasText: "15–19" }).click();
  await page.waitForTimeout(300);
  await tab(page, "Events");
  await shot(page, `${tag}-13-jobs-events`);
  await page.locator('[data-group="hiring"] .chip', { hasText: "Hiring down" }).click();
  await page.waitForTimeout(300);
  const nDown = await page.locator(".evrow").count();
  check(`${tag}: events filter by hiring direction`, nDown > 0 && (await page.locator(".evg.up").count()) === 0, `${nDown} down`);
  await page.locator('[data-group="hiring"] .chip', { hasText: "All" }).click();
  await tab(page, "Coverage");
  await page.locator("svg.heat rect.hc").nth(5).click();
  await page.waitForTimeout(200);
  await shot(page, `${tag}-14-jobs-coverage`);
  await tab(page, "Explore");
  await page.waitForSelector(".srow");
  await shot(page, `${tag}-15-jobs-explore`);
  await page.locator(".srow").first().click();
  await page.waitForSelector("#sheet.on svg.chart");
  await page.waitForTimeout(300);
  await shot(page, `${tag}-16-jobs-series-sheet`);
  await closeSheet(page);
  await page.locator(".search input").fill("unemployment");
  await page.waitForTimeout(300);
  check(`${tag}: explorer search narrows the list`, (await page.locator(".srow").count()) > 0 && /unemploy/i.test(await page.locator(".srow").first().innerText()));
  await page.locator(".search input").fill("");
  await page.locator(".switch", { hasText: "Confirmed only" }).click();
  await page.waitForTimeout(300);
  await tab(page, "Charts");
  await shot(page, `${tag}-17-jobs-confirmed-only`);
  await page.locator(".switch", { hasText: "Confirmed only" }).click();
  await page.waitForTimeout(200);

  // 6: period report + print
  await page.click('a[data-act="open-report"]');
  await page.waitForSelector(".report-page .rp-fig");
  await page.waitForTimeout(300);
  await shot(page, `${tag}-20-report`);
  await shot(page, `${tag}-21-report-full`, true);
  check(`${tag}: report has period cards, charts, events table, trust legend`,
    (await page.locator(".report-page .period").count()) === 9 && (await page.locator(".report-page svg.chart").count()) === 9 && (await page.locator(".rp-table tbody tr").count()) > 0 && (await page.locator(".rp-trust .tb").count()) === 3);
  await page.emulateMedia({ media: "print" });
  const navHidden = await page.evaluate(() => getComputedStyle(document.querySelector(".tabbar")).display === "none" && getComputedStyle(document.querySelector(".report-actions")).display === "none");
  check(`${tag}: print CSS hides navigation and buttons`, navHidden);
  await page.pdf({ path: join(SHOTS, `${tag}-report.pdf`), format: "A4", printBackground: true });
  await page.emulateMedia({ media: "screen" });
  check(`${tag}: report PDF saved`, existsSync(join(SHOTS, `${tag}-report.pdf`)));
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 5000 }).catch(() => null), page.click('[data-act="share-html"]')]);
  if (download) {
    const p = join(TMP, `${tag}-share.html`);
    await download.saveAs(p);
    const html = readFileSync(p, "utf8");
    check(`${tag}: Share HTML gives one self-contained file`, html.startsWith("<!doctype html>") && html.includes("<style>") && !/<script|src="http/i.test(html), `${Math.round(html.length / 1024)} kB`);
  } else check(`${tag}: Share HTML (share sheet or download)`, false, "no download event");

  // AI Egypt
  await go(page, "#/p/ai-egypt");
  await page.waitForSelector(".rep");
  await shot(page, `${tag}-30-ai-start`);
  await tab(page, "Read");
  await shot(page, `${tag}-31-ai-chapters`);
  await page.locator(".chrow").nth(1).click();
  await page.waitForSelector(".prose-body h1");
  await page.waitForTimeout(200);
  await shot(page, `${tag}-32-ai-chapter`);
  check(`${tag}: chapter reader renders sanitised HTML`, (await page.locator(".prose-body script, .prose-body [onclick], .prose-body style").count()) === 0 && (await page.locator(".prose-body table").count()) > 0);
  await go(page, "#/p/ai-egypt");
  await tab(page, "Companies");
  await shot(page, `${tag}-33-ai-companies`);
  const all = await page.locator(".crow2").count();
  await page.locator(".switch", { hasText: "Shortlist only" }).click();
  await page.waitForTimeout(300);
  const nShort = await page.locator(".crow2").count();
  check(`${tag}: shortlist toggle filters the table`, nShort > 0 && nShort < all + 1 && (await page.locator(".lead-line b").first().textContent()) !== "342", `${nShort} on shortlist`);
  await page.locator(".chip", { hasText: "A–Z" }).click();
  await page.waitForTimeout(200);
  await page.locator(".crow2").first().click();
  await page.waitForSelector("#sheet.on");
  await shot(page, `${tag}-34-ai-company-card`);
  await closeSheet(page);
  await page.locator(".switch", { hasText: "Shortlist only" }).click();
  await page.locator(".chip", { hasText: "Best fit" }).click();
  await tab(page, "Pay");
  await page.waitForSelector("svg.bands");
  await shot(page, `${tag}-35-ai-pay`);
  await tab(page, "People");
  await shot(page, `${tag}-36-ai-people`);

  // Orbit
  await go(page, "#/p/orbit");
  await page.waitForSelector(".orbit");
  await shot(page, `${tag}-40-orbit-verdict`);
  await tab(page, "Grid");
  await shot(page, `${tag}-41-orbit-grid`);
  check(`${tag}: grid shows 20 positions`, (await page.locator(".pgrid-t tbody tr").count()) === 20);
  await page.locator("a.cell").first().click();
  await page.waitForSelector(".playbook");
  await shot(page, `${tag}-42-orbit-playbook`);
  await go(page, "#/p/orbit");
  await tab(page, "Industries");
  await shot(page, `${tag}-43-orbit-industries`);
  await tab(page, "Drivers");
  await shot(page, `${tag}-44-orbit-drivers`);
  await aiMarket(page, tag);
  await go(page, "#/settings");
  await page.waitForSelector(".settings");
  await shot(page, `${tag}-50-settings`);

  // ending key: GitHub's expiry header within 30 days shows the warning
  await fetch(`${BASE}/__mock/expiry?days=12`);
  await page.click('[data-act="sync-now"]');
  await page.waitForTimeout(800);
  await go(page, "#/");
  await page.waitForTimeout(300);
  const warn = await page.locator(".banner.warn").count();
  check(`${tag}: key ending in 12 days shows a warning`, warn === 1, warn ? (await page.locator(".banner.warn b").first().textContent()) : "");
  await page.waitForTimeout(3000);
  await shot(page, `${tag}-51-key-ending`);
  await fetch(`${BASE}/__mock/expiry?days=`);

  // 4: offline
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector(".pcard", { timeout: 15000 });
  await go(page, "#/p/jobs");
  await page.waitForSelector(".ccard");
  const off = await page.locator(".chip-line").first().innerText();
  check(`${tag}: offline reload still shows the research`, (await page.locator(".ccard").count()) === 9, off.trim());
  await go(page, "#/p/ai-market");
  await page.waitForSelector(".xrep");
  await tab(page, "Creators");
  await page.waitForSelector(".xrow");
  check(`${tag}: offline, AI creators + market still shows its tables`, (await page.locator(".xrow").count()) > 20);
  await go(page, "#/p/jobs");
  await page.waitForSelector(".ccard");
  check(`${tag}: header says Offline`, /Offline/.test(await page.locator(".chip-line span").first().textContent()) || vp.width >= 760);
  await shot(page, `${tag}-60-offline`);
  await ctx.setOffline(false);
  await page.waitForTimeout(500);
  return { ctx, page, log };
}

// AI creators + market: the report view with collections
async function aiMarket(page, tag) {
  const noSideScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  await go(page, "#/");
  const line = await page.locator(".pcard", { hasText: "creators found" }).first().innerText().catch(() => "");
  check(`${tag}: home line "N creators found, M audited, top: <name> <followers>"`, /\d+ creators found, \d+ audited, top: .+ \d[\d.]*[KMB]?/.test(line), line.split("\n").find((l) => /creators found/.test(l)) || line.slice(0, 80));
  await go(page, "#/p/ai-market");
  await page.waitForSelector(".xrep");
  const tabs = ["Read first", "Chapters", "Tops", "Creators", "Discovered", "Builders", "Rivals", "Market"];
  check(`${tag}: AI market has its 8 tabs`, (await page.locator(".seg").allTextContents()).join("|") === tabs.join("|"));
  const bad = [];
  let n = 80;
  for (const t of tabs) {
    await tab(page, t);
    await page.waitForTimeout(250);
    const ok = t === "Read first" ? (await page.locator(".prose-body h1").count()) === 1
      : t === "Chapters" ? (await page.locator(".chrow").count()) >= 7
      : t === "Tops" ? (await page.locator(".trow").count()) === 10
      : (await page.locator(".xrow").count()) > 0;
    if (!ok || !(await noSideScroll())) bad.push(t);
    await shot(page, `${tag}-${n++}-mk-${t.toLowerCase().replace(/\s+/g, "-")}`);
  }
  check(`${tag}: every AI market tab renders, nothing wider than the screen`, bad.length === 0, bad.join(", "));
  await tab(page, "Read first");
  check(`${tag}: chapters keep Arabic right-to-left (dir="auto" survives the sanitiser)`, (await page.locator('.prose-body [dir="auto"]').count()) > 5);

  // Tops: platform and region chips
  await tab(page, "Tops");
  const ytFirst = await page.locator(".trow .ctitle").first().textContent();
  await page.locator('[data-group="plat"] .chip[data-v="tiktok"]').click();
  await page.waitForTimeout(200);
  const ttFirst = await page.locator(".trow .ctitle").first().textContent();
  const lead = await page.locator(".lead-line").first().textContent();
  check(`${tag}: Tops switches platform (YouTube -> TikTok)`, /TikTok/.test(lead) && ttFirst !== ytFirst && (await page.locator(".trow").count()) <= 10, `${ytFirst} -> ${ttFirst}`);
  await page.locator('[data-group="reg"] .chip[data-v="Egypt"]').click();
  await page.waitForTimeout(200);
  const subs = await page.locator(".trow .csub").allTextContents();
  check(`${tag}: Tops Egypt chip shows only Egypt`, subs.length > 0 && subs.every((x) => /Egypt|unknown|unverified|unclear|^\?/i.test(x)) && !subs.some((x) => /^(USA|Saudi|UAE|Kuwait)/.test(x.trim())), `${subs.length} rows`);
  await shot(page, `${tag}-88-mk-tops-tiktok-egypt`);
  await page.locator('[data-group="reg"] .chip[data-v="World"]').click();
  await page.locator('[data-group="plat"] .chip[data-v="youtube"]').click();
  await page.waitForTimeout(200);

  // Creators: sort by a column, filter chip, card with the platforms table
  await tab(page, "Creators");
  const before = await page.locator(".xrow .ctitle").first().textContent();
  await page.locator('.xhead [data-sort="name"]').click();
  await page.waitForTimeout(200);
  const names = await page.locator(".xrow .ctitle").allTextContents();
  const sortedOk = names.slice(0, 10).every((x, i, a) => i === 0 || a[i - 1].toLowerCase().localeCompare(x.toLowerCase()) <= 0);
  check(`${tag}: tapping a column sorts the table`, sortedOk && names[0] !== before && (await page.locator('.xhead [data-sort="name"]').getAttribute("aria-sort")) === "ascending", `${before} -> ${names[0]}`);
  await page.locator('.xhead [data-sort="biggest_followers"]').click();
  await page.waitForTimeout(150);
  const all = await page.locator(".xrow").count();
  await page.locator('[data-group="f:region"] .chip[data-v="Egypt"]').click();
  await page.waitForTimeout(200);
  const eg = await page.locator(".xrow").count();
  check(`${tag}: a filter chip narrows the table`, eg > 0 && eg < all, `${all} -> ${eg}`);
  await page.locator('[data-group="f:region"] .chip[data-v=""]').click();
  await page.waitForTimeout(150);
  await page.locator(".xrow").first().click();
  await page.waitForSelector("#sheet.on");
  await page.waitForTimeout(300);
  check(`${tag}: a creator card opens with every field (platforms as a table, lists as bullets)`,
    (await page.locator("#sheet .xt table").count()) > 0 && (await page.locator("#sheet .blist").count()) > 0 && (await page.locator("#sheet .xf").count()) > 8);
  await shot(page, `${tag}-89-mk-creator-card`);
  await page.locator("#sheet .xf", { hasText: "Platforms" }).first().scrollIntoViewIfNeeded();
  await shot(page, `${tag}-90-mk-creator-card-platforms`);
  await closeSheet(page);

  // the test record: javascript: stays text, https becomes a safe link
  await page.locator('[data-x="q"]').fill("zz test record");
  await page.waitForTimeout(250);
  check(`${tag}: search finds the test record`, (await page.locator(".xrow").count()) === 1);
  await page.locator(".xrow").first().click();
  await page.waitForSelector("#sheet.on");
  await page.waitForTimeout(250);
  const sheet = page.locator("#sheet");
  const unsafe = await sheet.locator('a[href^="javascript"], a[href^="http:"], [onerror], img').count();
  const okLink = sheet.locator('a[href="https://example.com/ok"]');
  const safe = (await okLink.count()) === 1 && (await okLink.getAttribute("target")) === "_blank" && (await okLink.getAttribute("rel")) === "noopener noreferrer";
  const txt = await sheet.innerText();
  check(`${tag}: a javascript: URL renders as text, https as a link that opens outside`,
    unsafe === 0 && safe && txt.includes("javascript:alert(1)") && txt.includes("<img src=x") && (await sheet.locator('a[href="https://example.com/inline"]').count()) === 1, `unsafe ${unsafe}, https ok ${safe}`);
  await shot(page, `${tag}-91-mk-unsafe-links`);
  await closeSheet(page);
  await page.locator('[data-x="q"]').fill("");
  await page.waitForTimeout(150);

  // Discovered: a scout record with a deep audit opens it
  await tab(page, "Discovered");
  if (!(await page.locator(".xmore[open]").count())) await page.locator(".xmore summary").click();
  await page.locator('[data-group="f:deep_audit"] .chip[data-v="Deep audit"]').click();
  await page.waitForTimeout(200);
  await page.locator(".xrow").first().click();
  await page.waitForSelector("#sheet.on");
  await page.locator('#sheet [data-x="open"]').click();
  await page.waitForTimeout(400);
  check(`${tag}: a discovered card opens its deep audit`, /Creators \(audited\)|Builders like you|Rivals/.test(await page.locator("#sheet .eyebrow").first().textContent()));
  await shot(page, `${tag}-92-mk-discovered-to-audit`);
  await closeSheet(page);
  await page.locator('[data-group="f:deep_audit"] .chip[data-v=""]').click();
  await page.waitForTimeout(150);
}

// ---------- run ----------
const phone = does("phone") ? await flow({ width: 390, height: 844 }, "phone") : null;
const desk = does("desk") ? await flow({ width: 1280, height: 800 }, "desk") : null;

// light theme looks (Milk)
if (does("rest")) {
  const { ctx } = await newCtx({ width: 390, height: 844 }, { scheme: "light" });
  const page = await ctx.newPage();
  await page.goto(URL0);
  await page.click('button[data-act="paste-key"]');
  await page.waitForSelector(".pcard");
  await page.waitForTimeout(3800);
  await shot(page, "light-home");
  await go(page, "#/p/jobs"); await page.waitForSelector(".ccard"); await shot(page, "light-jobs");
  await go(page, "#/p/orbit"); await tab(page, "Grid"); await shot(page, "light-orbit-grid");
  await ctx.close();
}

// 5: change one source value, publish with --no-push into the test data folder, reopen: toast + new value
if (phone) {
  const { page, log } = phone;
  const key = JSON.parse(readFileSync(join(TMP, "data/jobs/key_series.json"), "utf8")).series;
  const s = key.find((x) => /usd|dollar/i.test(x.label + x.unit)) || key[0];
  const sources = JSON.parse(readFileSync(join(dirname(PUBLISHER), "sources.json"), "utf8"));
  sources.products = sources.products.filter((p) => p.view !== "eyes");
  const brain = resolve(dirname(PUBLISHER), "..", "..");
  const jobs = sources.products.find((p) => p.id === "jobs");
  const csvPath = resolve(brain, jobs.sources.key_series);
  const lines = readFileSync(csvPath, "utf8").split(/\r?\n/);
  let lastIdx = -1;
  lines.forEach((l, i) => { if (l.startsWith(s.id + ",")) lastIdx = i; });
  const cells = lines[lastIdx].split(",");
  const valueCol = lines[0].split(",").indexOf("value");
  cells[valueCol] = "4321";
  lines[lastIdx] = cells.join(",");
  writeFileSync(join(TMP, "key_series.csv"), lines.join("\n"));
  jobs.sources.key_series = join(TMP, "key_series.csv");
  writeFileSync(join(TMP, "sources.json"), JSON.stringify(sources, null, 1));
  const out = execFileSync("py", ["-I", PUBLISHER, "--no-push", "--sources", join(TMP, "sources.json"), "--data", join(TMP, "data")], { encoding: "utf8" });
  check("publisher --no-push re-publishes the changed file", /Wrote \d+ files/.test(out) && /Not pushed/.test(out), out.split("\n").find((l) => l.startsWith("Wrote")) || out.slice(0, 120));
  await page.goto("about:blank");
  await page.goto(URL0 + "#/p/jobs");
  await page.locator("#toast.on").waitFor({ timeout: 15000 });
  const toast = await page.locator("#toast").textContent();
  check("reopened app shows the new-data toast", /New data: Jobs/.test(toast), toast);
  await tab(page, "Charts");
  await page.locator(".chip", { hasText: "24–" }).first().click();
  await page.waitForTimeout(500);
  const txt = await page.locator(".ccard", { hasText: s.label }).first().innerText();
  check("and the new value", txt.includes("4,321"), `${s.label}: ${txt.split("\n").slice(2, 3).join(" ")}`);
  await shot(page, "phone-70-new-data");
  void log;
}

if (does("rest")) await rest();
async function rest() {
// wrong key: the clear error, nothing saved
{
  const { ctx } = await newCtx({ width: 390, height: 844 }, { clip: ["github", "pat", "11WRONG".repeat(8)].join("_") });
  const page = await ctx.newPage();
  await page.goto(URL0);
  await page.click('button[data-act="paste-key"]');
  await page.waitForSelector(".unlock .err", { timeout: 10000 });
  const msg = await page.locator(".unlock .err").textContent();
  check("wrong key shows a clear error", /wrong or has expired/.test(msg), msg.trim());
  check("wrong key is not kept", (await page.evaluate(() => localStorage.getItem("mkr.token"))) === null);
  await shot(page, "phone-80-wrong-key");
  await ctx.close();
}
{
  const { ctx } = await newCtx({ width: 390, height: 844 }, { clip: "hello there" });
  const page = await ctx.newPage();
  await page.goto(URL0);
  await page.click('button[data-act="paste-key"]');
  await page.waitForSelector(".unlock .err");
  check("clipboard text that isn't a key says so", /isn't a GitHub key/.test(await page.locator(".unlock .err").textContent()));
  await ctx.close();
}

// classic key and a key that reaches other private repos: refused, not kept
{
  const { ctx } = await newCtx({ width: 390, height: 844 }, { clip: "ghp_" + "Ab12".repeat(9) });
  const page = await ctx.newPage();
  await page.goto(URL0);
  await page.click('button[data-act="paste-key"]');
  await page.waitForSelector(".unlock .err");
  check("classic ghp_ key is refused", /classic key/.test(await page.locator(".unlock .err").textContent()) && (await page.evaluate(() => localStorage.getItem("mkr.token"))) === null);
  await ctx.close();
}
{
  const { ctx } = await newCtx({ width: 390, height: 844 }, { clip: "wide-token" });
  const page = await ctx.newPage();
  await page.goto(URL0);
  await page.click('button[data-act="paste-key"]');
  await page.waitForSelector(".unlock .err", { timeout: 10000 });
  const msg = await page.locator(".unlock .err").textContent();
  check("a key that can read other private repos is refused", /can read other private repos\. Make one for mk-research-data only\./.test(msg) && (await page.evaluate(() => localStorage.getItem("mkr.token"))) === null, msg.trim());
  check("the key check called GET /user/repos?visibility=private", mock.cfg.hits.includes("/user/repos"));
  await shot(page, "phone-81-wide-key");
  await ctx.close();
}

// iPhone in a Safari tab: Add to Home Screen first, with a way to continue anyway
{
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  const { ctx } = await newCtx({ width: 390, height: 844 }, { ua: IPHONE });
  const page = await ctx.newPage();
  await page.goto(URL0);
  await page.waitForSelector(".unlock");
  const t = await page.locator(".unlock").innerText();
  check("iOS Safari tab: first screen is Open it now, then Add to Home Screen (Share, Add to Home Screen, open)", /Open it now/.test(t) && /add it to the\s+Home Screen first/i.test(t) && /Share/.test(t) && /Open\s+MK Research/i.test(t) && (await page.locator('[data-act="paste-key"]').count()) === 0);
  await shot(page, "phone-05-ios-add-to-home");
  await page.click('[data-act="safari-anyway"]');
  check("iOS: Continue in Safari anyway shows the key steps", (await page.locator('[data-act="paste-key"]').count()) === 1);
  await ctx.close();
}

// key saved, nothing on the phone yet, and the first sync fails: the error with Retry, never a spinner forever
{
  const { ctx, log } = await newCtx({ width: 390, height: 844 }, { saved: { token: "test-token", ageDays: 350 } });
  const page = await ctx.newPage();
  await fetch(`${BASE}/__mock/fail?path=manifest.json&status=403&remaining=0`);
  await page.goto(URL0);
  await page.waitForSelector(".loading.failed", { timeout: 10000 });
  let t = await page.locator(".loading.failed").innerText();
  check("first sync rate-limited (403, remaining 0): error + Retry, not 'make the key again'", /request limit/.test(t) && !/Make the key again/.test(t) && (await page.locator('[data-act="retry"]').count()) === 1, t.trim().split("\n")[0]);
  await shot(page, "phone-06-first-sync-failed");
  await fetch(`${BASE}/__mock/fail?path=jobs/events.json&status=404`);
  await page.click('[data-act="retry"]');
  await page.waitForFunction(() => /Part of the research/.test(document.querySelector(".loading.failed")?.textContent || ""), null, { timeout: 10000 });
  t = await page.locator(".loading.failed").innerText();
  check("a 404 on one data file is not a key problem (last good copy kept, Retry offered)", !/key/i.test(t) && (await page.locator(".unlock").count()) === 0, t.trim().split("\n")[0]);
  await fetch(`${BASE}/__mock/fail`);
  await page.click('[data-act="retry"]');
  await page.waitForSelector(".pcard", { timeout: 15000 });
  check("Retry after the failure brings the research", (await page.locator(".pcard").count()) === N_PRODUCTS);
  const w = await page.locator(".banner.warn").innerText().catch(() => "");
  check("key pasted 350 days ago, no readable expiry header: estimated warning", /may end around/.test(w), w.split("\n")[0]);
  await page.evaluate(() => { location.hash = "#/p/%E0%A4%A"; });
  await page.waitForTimeout(500);
  check("a malformed #hash falls back to home, no error", (await page.locator(".pcard").count()) === N_PRODUCTS && !log.errors.some((e) => /URI/.test(e)), log.errors.slice(0, 2).join(" | "));
  await ctx.close();
}

// a new app version waits, says so, and swaps in on one tap
{
  const { ctx, log } = await newCtx({ width: 390, height: 844 }, { saved: { token: "test-token", ageDays: 1 } });
  const page = await ctx.newPage();
  await page.goto(URL0);
  await page.waitForSelector(".pcard", { timeout: 15000 });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  check("no update toast on the first install", (await page.locator("#update").count()) === 0);
  await fetch(`${BASE}/__mock/swbump`);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  let shown = true;
  try { await page.waitForSelector("#update", { timeout: 15000 }); } catch { shown = false; }
  check("visible again + a new version: 'New version: tap to reload'", shown && (await page.locator("#update").textContent()) === "New version: tap to reload");
  if (shown) {
    await page.waitForTimeout(3800);
    await shot(page, "phone-07-new-version");
    await Promise.all([page.waitForEvent("load", { timeout: 15000 }), page.click("#update")]);
    await page.waitForSelector(".pcard", { timeout: 15000 });
    check("tap reloads into the new version (toast gone)", (await page.locator("#update").count()) === 0);
  }
  check("update flow: no console errors", log.errors.length === 0, log.errors.slice(0, 2).join(" | "));
  await ctx.close();
}

}

// 7: console and network, for both main runs
for (const [name, r] of [["phone", phone], ["desk", desk]].filter(([, x]) => x)) {
  const errs = r.log.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e));
  check(`${name}: no console errors`, errs.length === 0, errs.slice(0, 3).join(" | "));
  const foreign = r.log.requests.filter((u) => !u.startsWith(BASE + "/") && !u.startsWith("data:") && !u.startsWith("blob:"));
  check(`${name}: every request stays on this origin (shell + mock API)`, foreign.length === 0, `${r.log.requests.length} requests${foreign.length ? "; foreign: " + foreign.slice(0, 3).join(", ") : ""}`);
  const tokenInUrl = r.log.requests.some((u) => /test-token/.test(u));
  check(`${name}: the key never appears in a URL`, !tokenInUrl);
  await r.ctx.close();
}

await browser.close();
await mock.close();

// the front page inside the app, the CSP that lets exactly this page run, and the release of the next one
if (does("rest")) {
  for (const [name, args] of [...(hasFront ? [["the CSP names the front page's scripts, and its letters load", ["dev/eyes-hashes.mjs", "--check"]]] : []),
    ["the release in one command (dev/release.test.mjs)", ["--test", "dev/release.test.mjs"]], ["the front page in the app (dev/eyes-look.mjs)", ["dev/eyes-look.mjs"]]]) {
    let out = "", ok = false;
    try { out = execFileSync(process.execPath, args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); ok = true; }
    catch (e) { out = String(e.stdout || "") + String(e.stderr || ""); }
    check(name, ok, ok ? "" : out.split("\n").filter((l) => !/^(PASS|✔)/.test(l)).join(" | ").slice(0, 600));
  }
}
writeFileSync(join(SHOTS, PART === "all" ? "results.txt" : `results-${PART}.txt`), results.join("\n") + `\n\n${results.length - failed} passed, ${failed} failed\n`);
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
