// MK Research: the shell. Routes, the header chip, the unlock screen, Home and Settings.
// The product views (views/*.js) are picked by each product's `view` in the manifest, so a new product that reuses a
// view type needs no code here.
import * as R from "./rules.js";
import * as store from "./store.js";
import { esc, g, badge, toast, closeSheet, viewGlyph, $ } from "./ui.js";
import { VERSION } from "./version.js";

const VIEWS = {
  timeseries: () => import("./views/timeseries.js"),
  report: () => import("./views/report.js"),
  playbook: () => import("./views/playbook.js"),
  eyes: () => import("./views/eyes.js"),
};
const generic = () => import("./views/generic.js");

// ---------- prefs (no data in them: ranges, toggles, picked tabs) ----------
const PREFS = "mkr.prefs";
let prefsCache = null;
export function pref(key, dflt) {
  if (!prefsCache) { try { prefsCache = JSON.parse(localStorage.getItem(PREFS) || "{}") || {}; } catch { prefsCache = {}; } }
  return key in prefsCache ? prefsCache[key] : dflt;
}
export function setPref(key, value) {
  pref("_");
  prefsCache[key] = value;
  try { localStorage.setItem(PREFS, JSON.stringify(prefsCache)); } catch { /* private mode */ }
}

const app = document.getElementById("app");
const A = { route: null, unlockError: "", busy: false };

// iPhone/iPad: a key pasted in a Safari tab is not seen by the Home Screen app (separate storage), so on iOS outside
// the Home Screen app the first screen says "Add to Home Screen first".
const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => navigator.standalone === true || !!globalThis.matchMedia?.("(display-mode: standalone)").matches;
const SAFARI_OK = "mkr.inSafari";
const inSafariAnyway = () => { try { return sessionStorage.getItem(SAFARI_OK) === "1"; } catch { return false; } };

function parseRoute() {
  const h = location.hash.replace(/^#\/?/, "");
  let parts;
  try { parts = h.split("/").filter(Boolean).map(decodeURIComponent); } catch { return { name: "home" }; } // malformed %
  if (parts[0] === "p" && parts[1]) return { name: "product", id: parts[1], sub: parts[2] || "", arg: parts.slice(3).join("/") };
  if (parts[0] === "settings") return { name: "settings" };
  if (parts[0] === "reports") return { name: "reports" };
  return { name: "home" };
}
export function go(path) { if (location.hash !== "#" + path) location.hash = path; else render(); }

// The front page (view "eyes") takes the whole screen; everything else is a report.
const eyesOf = (m) => m?.products.find((p) => p.view === "eyes") || null;
const shaOf = (p) => p?.files.find((f) => f.path === "eyes/index.html")?.sha256 || "";
const onScreen = () => !!document.querySelector(".eyes-root iframe");
let shownPage = ""; // which copy of the front page is on the screen
let openNew = false; // he tapped "New morning": the stored page may take the place of the one on the screen
const reportsOf = (m) => (m?.products || []).filter((p) => p.view !== "eyes");

// ---------- chrome ----------
function chipText() {
  const m = store.manifest();
  const st = store.status();
  if (!m) return st.syncing ? "Getting your research…" : "";
  const offline = navigator.onLine === false || st.code === "offline" || st.code === "github-unreachable";
  const asOf = `Data as of ${R.publishedWords(m.published_at)}`;
  if (st.syncing) return `${asOf} · checking…`;
  return offline ? `Offline · ${asOf}` : `${asOf} · checked ${R.ago(store.lastChecked())}`;
}
function updateChip() {
  const t = chipText();
  const offline = /^Offline/.test(t);
  for (const el of document.querySelectorAll("[data-chip]")) {
    el.querySelector("span").textContent = t;
    el.classList.toggle("off", offline);
    el.querySelector(".gl")?.classList.toggle("hide", !offline);
  }
}

function navItems() {
  const m = store.manifest();
  const items = [{ href: "#/", label: eyesOf(m) ? "Now" : "Home", glyph: "home", key: "home" }];
  for (const p of reportsOf(m)) items.push({ href: `#/p/${p.id}`, label: p.short, glyph: viewGlyph(p.view), key: p.id });
  return items;
}
function frame(title, body, { back = "", active = "home", actions = "" } = {}) {
  const items = navItems();
  const tabs = items.map((it) => `<a href="${it.href}" class="tab${it.key === active ? " on" : ""}"${it.key === active ? ' aria-current="page"' : ""}>${g(it.glyph)}<span>${esc(it.label)}</span></a>`).join("");
  const rail = items.map((it) => `<a href="${it.href}" class="rail-item${it.key === active ? " on" : ""}"${it.key === active ? ' aria-current="page"' : ""}>${g(it.glyph)}<span>${esc(it.label)}</span></a>`).join("")
    + `<a href="#/settings" class="rail-item${active === "settings" ? " on" : ""}">${g("gear")}<span>Settings</span></a>`;
  const warn = keyBanner();
  return `<div class="shell">
    <aside class="rail" aria-label="Places"><div class="wordmark">MK Research</div><nav>${rail}</nav>
      <div class="rail-foot"><p class="chip-line" data-chip>${g("offline", "hide")}<span></span></p><p class="ver">App ${esc(VERSION)}</p></div></aside>
    <div class="main">
      <header class="top">
        <div class="top-row">
          ${back ? `<a class="iconbtn back" href="${back}" aria-label="Back">${g("back")}</a>` : ""}
          <h1 class="${title === "MK Research" ? "wordmark" : "title"}">${esc(title)}</h1>
          <div class="top-actions">${actions}<a class="iconbtn gear" href="#/settings" aria-label="Settings">${g("gear")}</a></div>
        </div>
        <p class="chip-line" data-chip>${g("offline", "hide")}<span></span></p>
      </header>
      ${warn}
      <main id="view" tabindex="-1">${body}</main>
    </div>
    <nav class="tabbar" aria-label="Places">${tabs}</nav>
  </div>`;
}

// Expired, removed or ending key: one card with the same two buttons as the first screen.
function keyBanner() {
  const st = store.status();
  if (st.code === "token" || st.code === "access") {
    return `<section class="banner bad" role="alert">${g("alert")}<div><p><b>${esc(st.error)}</b></p>${keyButtons()}</div></section>`;
  }
  const w = store.expiryWarning();
  if (w) {
    const when = R.fmtDay(new Date(w.at).toISOString());
    const words = w.days <= 0 ? "Your key has reached its end date." : w.estimated
      ? `Your key may end around ${when} (keys last up to a year).` : `Your key ends in ${w.days} day${w.days === 1 ? "" : "s"}, on ${when}.`;
    return `<section class="banner warn" role="status">${g("key")}<div><p><b>${esc(words)}</b> Make a new one before then.</p>${keyButtons()}</div></section>`;
  }
  return "";
}
function keyButtons() {
  return `<div class="row2"><a class="btn" href="${esc(R.KEY_URL)}" target="_blank" rel="noopener noreferrer" data-act="get-key">${g("key")}Get key</a>
    <button type="button" class="btn primary" data-act="paste-key">${g("paste")}Paste key</button></div>`;
}

// ---------- unlock ----------
function openNow() {
  return `<a class="btn primary big open-now" href="${esc(R.OPEN_URL)}" target="_blank" rel="noopener noreferrer">Open it now</a>
      <p class="sub center">Uses your Claude login. No key.</p>`;
}
function homeScreenFirstHtml() {
  return `<section class="unlock" aria-labelledby="unlock-h">
    <div class="unlock-card a2hs">
      <img class="unlock-logo" src="icons/icon.svg" alt="" width="72" height="72">
      <h1 id="unlock-h"><span class="wordmark">MK Research</span></h1>
      <p class="lede"><b>To keep it in this app, add it to the Home Screen first.</b> On iPhone the key has to be pasted inside the Home Screen app; a key pasted here in Safari stays in Safari.</p>
      ${openNow()}
      <ol class="steps">
        <li><span class="n">1</span><div><p class="step-t">Tap ${g("share", "inl")} <b>Share</b></p><p class="sub">The square with an arrow, in Safari's bar.</p></div></li>
        <li><span class="n">2</span><div><p class="step-t">Tap <b>Add to Home Screen</b></p><p class="sub">Scroll the list down if you don't see it, then tap <b>Add</b>.</p></div></li>
        <li><span class="n">3</span><div><p class="step-t">Open <b>MK Research</b></p><p class="sub">From your Home Screen. It asks for the key there.</p></div></li>
      </ol>
      <p class="sub center"><a href="#" data-act="safari-anyway">Continue in Safari anyway</a></p>
    </div></section>`;
}
function unlockHtml() {
  if (IOS && !standalone() && !inSafariAnyway()) return homeScreenFirstHtml();
  return `<section class="unlock" aria-labelledby="unlock-h">
    <div class="unlock-card">
      <img class="unlock-logo" src="icons/icon.svg" alt="" width="72" height="72">
      <h1 id="unlock-h"><span class="wordmark">MK Research</span></h1>
      ${openNow()}
      <p class="lede">Your research, private to you. Make a read-only key once, then paste it. No typing.</p>
      <ol class="steps">
        <li><span class="n">1</span><div><a class="btn big" href="${esc(R.KEY_URL)}" target="_blank" rel="noopener noreferrer" data-act="get-key">${g("key")}Get key</a>
          <p class="sub">GitHub opens with the key filled in. Under <b>Repository access</b> pick <b>Only select repositories</b>, then <b>${esc(R.REPO_NAME)}</b>. Tap <b>Generate token</b>, then <b>Copy</b>.</p></div></li>
        <li><span class="n">2</span><div><button type="button" class="btn primary big" data-act="paste-key"${A.busy ? " disabled" : ""}>${g("paste")}${A.busy ? "Checking…" : "Paste key"}</button>
          <p class="sub">Comes back here and reads the key you copied. It stays on this phone and can only read your research.</p></div></li>
      </ol>
      ${A.unlockError ? `<p class="err" role="alert">${g("alert")}<span>${esc(A.unlockError)}</span></p>` : ""}
    </div></section>`;
}
async function pasteKey() {
  if (A.busy) return;
  let text = "";
  try {
    if (!navigator.clipboard?.readText) throw new Error("blocked");
    text = await navigator.clipboard.readText();
  } catch { return keyError("clipboard-blocked"); }
  if (!String(text || "").trim()) return keyError("no-key");
  const t = R.cleanToken(text);
  if (/^gh[a-z]_/.test(t)) return keyError("classic-key");
  if (!R.looksLikeKey(t, !!store.DEV)) return keyError("not-a-key");
  A.busy = true; A.unlockError = ""; render();
  const r = await store.tryKey(t);
  A.busy = false;
  if (!r.ok) return keyError(r.code, r.message);
  store.saveToken(t, r.expiry);
  store.persist();
  A.unlockError = "";
  const s = await store.sync({ force: true });
  if (s.error && !store.manifest()) { render(); return; } // the error and a Retry button (or the key screen for a bad key)
  toast("Key saved. Your research is on this phone now.");
  go("/");
  render();
}
function keyError(code, message) {
  A.busy = false;
  A.unlockError = message || R.ERRORS[code] || R.ERRORS.invalid;
  if (store.manifest()) toast(A.unlockError, { ms: 6000 });
  render();
}

// ---------- home ----------
function homeHtml() {
  const m = store.manifest();
  const cards = reportsOf(m).map((p) => `<a class="pcard" href="#/p/${esc(p.id)}">
      <span class="picon v-${esc(viewGlyph(p.view))}">${g(viewGlyph(p.view))}</span>
      <span class="pbody"><span class="ptitle">${esc(p.title)}</span>
        <span class="phead">${esc(p.headline || "")}</span>
        <span class="pmeta">As of ${esc(R.fmtDay(p.as_of))}${p.date_min ? ` · ${esc(String(p.date_min).slice(0, 4))}–${esc(String(p.date_max).slice(0, 4))}` : ""}</span></span>
      ${g("chev", "go")}</a>`).join("");
  return `<section class="home">
    <h2 class="serif-head">Your research</h2>
    <div class="pcards">${cards || `<p class="empty-note">No research published yet.</p>`}</div>
    <div class="foot-note"><p class="legend-line">${badge("Confirmed")} Confirmed <span class="sep">·</span> ${badge("Likely")} Likely <span class="sep">·</span> ${badge("Unverified")} Unverified</p><p>Every number carries one.</p></div>
  </section>`;
}

// ---------- settings ----------
async function settingsHtml() {
  const k = store.keyInfo();
  const info = await store.storageInfo();
  const w = store.expiryWarning();
  const m = store.manifest();
  const files = m ? m.products.reduce((n, p) => n + p.files.length, 0) : 0;
  const bytes = m ? m.products.reduce((n, p) => n + p.files.reduce((a, f) => a + (f.bytes || 0), 0), 0) : 0;
  return `<section class="settings">
    <div class="card">
      <h2>Data</h2>
      <dl class="facts">
        <dt>Published</dt><dd>${m ? esc(R.publishedWords(m.published_at)) : "–"}</dd>
        <dt>Last check</dt><dd>${esc(R.ago(store.lastChecked()))}</dd>
        <dt>On this phone</dt><dd class="num">${files} files · ${(bytes / 1e6).toFixed(1)} MB</dd>
        <dt>Kept offline</dt><dd>${info.persisted ? "Yes, kept by the browser" : "Yes (the browser may clear it if space runs low)"}</dd>
      </dl>
      <button type="button" class="btn primary wide" data-act="sync-now">${g("sync")}Sync now</button>
    </div>
    <div class="card">
      <h2>Key</h2>
      <dl class="facts">
        <dt>Saved</dt><dd>${k.saved ? esc(R.fmtDay(new Date(k.savedAt || Date.now()).toISOString())) : "No key"}</dd>
        <dt>Ends</dt><dd>${k.expiry ? esc(R.fmtDay(new Date(k.expiry).toISOString())) : k.savedAt ? `about ${esc(R.fmtDay(new Date(k.savedAt + R.KEY_DAYS * 864e5).toISOString()))}` : "–"}${w ? " · soon" : ""}</dd>
      </dl>
      ${keyButtons()}
      <button type="button" class="btn danger wide" data-act="forget">Forget key</button>
      <p class="sub">Forget key removes the key, all research and everything you marked from this phone.</p>
    </div>
    <p class="ver">App ${esc(VERSION)}${store.DEV ? " · dev mock" : ""}</p>
  </section>`;
}

// ---------- offers: one tap at the top of the screen, and nothing happens without it ----------
function offer(id, act, words, on) {
  let box = document.getElementById("offers");
  if (!box) {
    if (!on) return;
    box = document.createElement("div");
    box.id = "offers";
    box.setAttribute("role", "status");
    document.body.appendChild(box);
  }
  const old = document.getElementById(id);
  if (!on) { old?.remove(); return; }
  if (old) return;
  const el = document.createElement("button");
  el.type = "button";
  el.id = id;
  el.dataset.act = act;
  el.textContent = words;
  box.appendChild(el);
}
const offerMorning = (on) => offer("morning", "open-morning", "New morning: tap to open", on);
// the word about another version (below) stands only on the home route, and carries this button itself
const versionWord = () => (parseRoute().name === "home" ? $(".needs-version") : null);
const offerVersion = () => offer("update", "reload-new", "New version: tap to reload", !!newWorker && !versionWord());
// everywhere else the key card says it (keyBanner); the front page has no place for that card, so it is one tap to Settings
const keyEnded = () => ["token", "access"].includes(store.status().code);
const offerKey = () => offer("key", "open-settings", "Your key has ended: tap for Settings", keyEnded() && parseRoute().name === "home" && onScreen());

// ---------- a front page made for another version of this app ----------
// The CSP of this version does not name its scripts, so it cannot run here. He is told, and never sent into the reports.
function otherVersionHtml() {
  const st = store.status();
  const offline = navigator.onLine === false || st.code === "offline" || st.code === "github-unreachable";
  const [title, words, button] = newWorker
    ? ["Tap New version", "This morning was made for the new version of the app. One tap, and it opens.", `<button type="button" class="btn primary big" data-act="reload-new">New version</button>`]
    : looking || st.syncing || worker?.installing
      ? ["One moment", "This morning was made for another version of the app. Looking for it…", `<div class="spinner"></div>`]
      : offline
        ? ["This morning needs the internet once", "It was made for another version of the app, and that is not on this phone yet. Connect, and it comes by itself.", ""]
        : st.code === "token" || st.code === "access"
          ? ["This morning waits for a new key", "It was made for another version of the app. With a new key the right one comes.", ""]
          : ["The new version is on its way", "This morning was made for it. When it is here, this screen says so.", `<button type="button" class="btn" data-act="look-again">${g("sync")}Look again</button>`];
  return `<section class="needs-version" role="status"><h2>${esc(title)}</h2><p>${esc(words)}</p>${button}<p><a href="#/reports">Open the reports</a></p></section>`;
}
function updateVersionWord() {
  const el = versionWord();
  if (el) el.outerHTML = otherVersionHtml();
  offerVersion();
}

// ---------- render ----------
let renderSeq = 0;
export async function render() {
  const seq = ++renderSeq;
  const r = parseRoute();
  A.route = r;
  closeSheet(true);
  if (r.name !== "home" || !store.token() || !store.manifest()) { offerMorning(false); openNew = false; offerVersion(); offerKey(); }
  if (!store.token()) { app.innerHTML = unlockHtml(); document.title = "MK Research"; return; }
  if (!store.manifest()) {
    const st = store.status();
    // a bad key: back to the key screen with the reason
    if ((st.code === "token" || st.code === "access") && !st.syncing && !A.busy) { A.unlockError = st.error; app.innerHTML = unlockHtml(); return; }
    // any other failure before the first copy (offline, rate limit, unreadable data): say so, with Retry
    const failed = st.code && !st.syncing;
    app.innerHTML = frame("MK Research", failed
      ? `<div class="loading failed" role="alert">${g("alert")}<p>${esc(st.error)}</p><button type="button" class="btn primary" data-act="retry">${g("sync")}Retry</button></div>`
      : `<div class="loading"><div class="spinner"></div><p>Getting your research…</p></div>`);
    updateChip();
    return;
  }
  if (r.name === "home" && eyesOf(store.manifest())) {
    document.title = "MK Research";
    // The page he is in stays as it is, whatever arrives: he may be reading or typing. A new morning is offered at the
    // top, and only his tap puts it in the old one's place.
    if (onScreen() && shownPage === shaOf(eyesOf(store.manifest()))) { offerMorning(false); openNew = morningWaits = false; return; }
    let mod, page = null;
    try { mod = await VIEWS.eyes(); page = await mod.page(); } catch (e) { console.warn("front page failed", e?.name); }
    if (seq !== renderSeq) return;
    if (onScreen() && !(openNew && page)) {
      openNew = false;
      morningWaits = !page;
      offerMorning(!!page);
      if (!page) lookForVersion();
      return;
    }
    openNew = morningWaits = false;
    offerMorning(false);
    if (!page) {
      app.innerHTML = frame("MK Research", otherVersionHtml(), { active: "home" });
      updateChip();
      offerVersion();
      lookForVersion();
      return;
    }
    shownPage = page.sha;
    app.innerHTML = `<div id="view" class="eyes-root" tabindex="-1"></div>`;
    mod.render($("#view"), page.html, { go });
    offerVersion();
    offerKey();
    return;
  }
  if (r.name === "settings") {
    const body = await settingsHtml();
    if (seq !== renderSeq) return;
    app.innerHTML = frame("Settings", body, { back: eyesOf(store.manifest()) ? "#/reports" : "#/", active: "settings" });
    document.title = "Settings · MK Research";
    updateChip();
    return;
  }
  if (r.name === "product") {
    const p = store.product(r.id);
    if (!p) { go("/"); return; }
    const mod = await (VIEWS[p.view] || generic)();
    if (seq !== renderSeq) return;
    if (p.view === "eyes") { go("/"); return; }
    const back = r.sub ? `#/p/${p.id}` : eyesOf(store.manifest()) ? "#/reports" : "#/";
    const sub = mod.title?.(p, r) || p.short;
    app.innerHTML = frame(sub, `<div class="loading"><div class="spinner"></div></div>`, { back, active: p.id, actions: mod.actions?.(p, r) || "" });
    document.title = `${p.short} · MK Research`;
    updateChip();
    const root = $("#view");
    try { await mod.render(root, p, r, { pref, setPref, go, seq: () => seq === renderSeq }); }
    catch (e) {
      if (seq !== renderSeq) return;
      root.innerHTML = `<p class="err">${g("alert")}<span>This part of the research couldn't be shown. ${esc(e?.code ? e.message : "")}</span></p>`;
      console.warn("view failed", e?.name);
    }
    return;
  }
  app.innerHTML = frame("MK Research", homeHtml(), { active: eyesOf(store.manifest()) ? "" : "home" });
  document.title = "MK Research";
  updateChip();
}

// ---------- events ----------
document.addEventListener("click", async (e) => {
  const a = e.target.closest("[data-act]");
  if (!a) return;
  const act = a.dataset.act;
  if (act === "paste-key") { e.preventDefault(); pasteKey(); }
  else if (act === "safari-anyway") { e.preventDefault(); try { sessionStorage.setItem(SAFARI_OK, "1"); } catch { /* fine */ } render(); }
  else if (act === "retry") { e.preventDefault(); a.disabled = true; lastSync = Date.now(); await store.sync({ force: true }); }
  else if (act === "reload-new") { e.preventDefault(); a.disabled = true; newWorker?.postMessage({ type: "skip-waiting" }); }
  else if (act === "open-settings") { e.preventDefault(); go("/settings"); }
  else if (act === "open-morning") { e.preventDefault(); a.disabled = true; openNew = true; render(); }
  else if (act === "look-again") { e.preventDefault(); if (!worker) { location.reload(); return; } lastSync = Date.now(); store.sync({ force: true }); lookForVersion(); }
  else if (act === "sync-now") {
    e.preventDefault();
    a.disabled = true;
    const r = await store.sync({ force: true });
    toast(r.error ? R.ERRORS[r.error] || R.ERRORS.invalid : r.changed?.length ? "New data is in." : "Up to date.");
    render();
  } else if (act === "forget") {
    e.preventDefault();
    if (a.dataset.sure !== "1") { a.dataset.sure = "1"; a.textContent = "Tap again: key, research and marks go"; return; }
    document.querySelector(".eyes-root")?.remove(); // the front page first, or it could write a mark once more
    await store.forget({ marks: true });
    A.unlockError = "";
    go("/");
    render();
  }
});

let lastSync = 0;
async function syncNow(force = false) {
  if (!store.token()) return;
  if (!force && Date.now() - lastSync < 20000) return;
  lastSync = Date.now();
  await store.sync();
}
store.events.addEventListener("state", () => { updateChip(); updateVersionWord(); offerKey(); });
store.events.addEventListener("data", (e) => {
  const { changed, first } = e.detail;
  const r = parseRoute();
  // over the front page, its own news is the offer at the top (render), not a word that it is already here
  const said = r.name === "home" && onScreen() ? changed.filter((id) => id !== eyesOf(store.manifest())?.id) : changed;
  if (!first && said.length) toast(`New data: ${said.map((id) => store.product(id)?.short || id).join(", ")}`, { ms: 5000 });
  // he reads a report and the news is not in it: it stays as it is, open cards and all
  if (!first && r.name === "product" && !changed.includes(r.id)) { updateChip(); return; }
  render();
});
let lastCode = "";
store.events.addEventListener("state", () => {
  // nothing on this phone yet: every change of the sync state is the whole screen (spinner, error + Retry, key screen)
  if (!store.manifest() && store.token()) { lastCode = store.status().code; render(); return; }
  const code = store.status().code;
  if ((code === "token" || code === "access") !== (lastCode === "token" || lastCode === "access")) { lastCode = code; render(); }
  lastCode = code;
});
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") syncNow(); });
addEventListener("online", () => { updateChip(); syncNow(true); if (versionWord()) lookForVersion(); });
addEventListener("offline", () => { updateChip(); updateVersionWord(); });
addEventListener("hashchange", () => { render(); document.getElementById("view")?.focus({ preventScroll: true }); scrollTo(0, 0); });
setInterval(() => { updateChip(); if (versionWord() && document.visibilityState === "visible" && !newWorker) lookForVersion(); }, 30000);

// ---------- new app versions ----------
// The whole shell comes from one versioned cache (sw.js). A new version installs beside it and waits; the app offers
// "New version: tap to reload", and only that tap swaps it in, so a page never mixes old and new files.
let newWorker = null; // a new version that waits for his tap
let worker = null; // this app's own registration
let looking = false; // asking whether there is a new version
let morningWaits = false; // a new morning is stored that only another version can show
function offerUpdate(w) {
  if (!w || !navigator.serviceWorker.controller) return; // first install: nothing to replace
  newWorker = w;
  updateVersionWord();
  if (morningWaits && onScreen()) toast("The new morning needs the new version.", { ms: 6000 });
  morningWaits = false;
}
async function lookForVersion() {
  if (newWorker) offerUpdate(newWorker); // it waits already; perhaps an even newer one is there
  if (!worker || looking) return;
  looking = true;
  updateVersionWord();
  try { await worker.update(); } catch { /* offline, or nobody answers: the word on the screen says so */ }
  looking = false;
  updateVersionWord();
}
if ("serviceWorker" in navigator) {
  let reloading = false;
  navigator.serviceWorker.register("./sw.js").then((reg) => {
    worker = reg;
    if (reg.waiting) offerUpdate(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const w = reg.installing;
      w?.addEventListener("statechange", () => { if (w.state === "installed") offerUpdate(w); else updateVersionWord(); });
    });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") lookForVersion(); });
    if (versionWord()) lookForVersion();
  }).catch(() => { /* no offline shell this time */ });
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!newWorker || reloading || document.body.classList.contains("printing")) return;
    reloading = true;
    location.reload();
  });
}

// Up to 1.4.1 the app went to the reports by itself when it could not run the stored page, and an update left him there. The
// first start of a newer version takes him back to the front page; after that, #/reports is where he wants to be.
function backFromTheReports() {
  let before = VERSION;
  try { before = localStorage.getItem("mkr.ran"); localStorage.setItem("mkr.ran", VERSION); } catch { /* blocked */ }
  if (!before && parseRoute().name === "reports" && eyesOf(store.manifest())) history.replaceState(null, "", `${location.pathname}${location.search}#/`);
}

(async () => {
  await store.init();
  backFromTheReports();
  render();
  if (store.token()) { lastSync = Date.now(); store.persist(); await store.sync(); }
})();
