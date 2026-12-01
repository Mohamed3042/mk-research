// The report view (AI Egypt, and any later product with a data.json and chapters): start page, chapter reader,
// company table with shortlist and sort, company card, pay bands and the engineers section. No date filter.
// A product whose data.json declares `collections` gets the generic tabs of views/collections.js instead.
import * as R from "../rules.js";
import * as store from "../store.js";
import * as C from "../charts.js";
import { sanitize } from "../sanitize.js";
import { render as renderCollections } from "./collections.js";
import { esc, g, badge, chips, segs, openSheet, generic, humanKey, linkOut, brief, $, $$ } from "../ui.js";

const TABS = [{ v: "start", label: "Start" }, { v: "read", label: "Read" }, { v: "companies", label: "Companies" }, { v: "pay", label: "Pay" }, { v: "people", label: "People" }];
const KNOWN = new Set(["meta", "read_first", "shortlist", "companies", "pay", "engineers", "chapters"]);
const COMPANY_KNOWN = new Set(["id", "name", "segment", "checked", "verdict", "website", "city", "what", "ai_focus", "ai_core", "size", "ai_team", "owner", "funding",
  "status", "status_note", "open_ai_roles", "roles", "how_they_hire", "careers_url", "measured_on", "stack", "salary", "work_mode", "rating", "review_count",
  "praise", "complaints", "kuwait", "gulf", "leaders", "fit", "red_flags", "sources", "verifier_note", "tag"]);
const SEG = { ai_product_startup: "AI startup", ai_services_consulting: "AI services", gulf_regional_with_egypt_team: "Gulf firm, Egypt team", enterprise_ai_team: "Enterprise AI team",
  gov_academic: "Gov / academic", ai_data_remote_platform: "Data / remote platform", rnd_lab_international: "R&D lab" };
const STATUS = { growing: "Growing", stable: "Stable", cutting: "Cutting", closed: "Closed", unclear: "Unclear" };
const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (typeof v === "string" ? v : v == null ? "" : String(v));
const nameKey = (s) => str(s).toLowerCase().replace(/\([^)]*\)/g, "").replace(/[^a-z0-9]/g, "");

export const title = (p, r) => (r.sub === "ch" ? "Chapter" : p.short);

function normCur(c) { c = str(c).toUpperCase().replace(/\s+/g, ""); return /^(LE|L\.E\.?|E£|EGY|EGP)$/.test(c) ? "EGP" : c; }
function perMonth(period) {
  const p = str(period).toLowerCase().trim();
  if (/^(hour|per task|per project|one-time)/.test(p) || !p || p === "unknown") return 0;
  if (/^(year|annual)/.test(p)) return 1 / 12;
  if (/^month/.test(p)) return 1;
  if (/hour|per task|per project/.test(p)) return 0;
  if (/month/.test(p) && !/year|annu/.test(p)) return 1;
  if (/year|annu/.test(p)) return 1 / 12;
  return 0;
}
function levelOf(l) {
  l = str(l).toLowerCase();
  if (/intern|trainee|junior|entry|graduate|fresh|\bjr\b/.test(l)) return "Junior";
  if (/senior|\bsr\b|lead|staff|principal|head|manager|director/.test(l)) return "Senior";
  if (/mid|intermediate/.test(l)) return "Mid";
  return "Any";
}
function payRows(d) {
  return arr(d.pay?.rows).map((r, i) => {
    const f = perMonth(r.period);
    const lo = typeof r.low === "number" ? r.low * f : null, hi = typeof r.high === "number" ? r.high * f : null;
    return { i, r, f, lo: lo ?? hi, hi: hi ?? lo, cur: normCur(r.currency), level: levelOf(r.level), tag: R.TAGS.includes(r.tag) ? r.tag : R.normTag(r.confidence),
      label: `${str(r.role).replace(/\s*\(.*$/, "").slice(0, 60)}${r.company ? ` · ${str(r.company)}` : ""}` };
  }).filter((x) => x.f && x.lo != null && x.lo > 0);
}

function companySheet(c, shortSet) {
  const fit = c.fit || {};
  const known = Object.fromEntries(Object.entries(c).filter(([k]) => !COMPANY_KNOWN.has(k)));
  const list = (title, items) => (arr(items).length ? `<h3>${title}</h3><ul class="blist">${arr(items).slice(0, 8).map((x) => `<li>${typeof x === "string" ? esc(R.stripTags(x)) : generic(x)}</li>`).join("")}</ul>` : "");
  const pay = arr(c.salary).filter((s) => s && typeof s === "object");
  openSheet(`<p class="eyebrow">${esc(SEG[c.segment] || humanKey(c.segment || ""))}${c.city ? ` · ${esc(c.city)}` : ""}</p>
    <h2 class="sheet-h">${esc(c.name)} ${badge(c.tag, { word: true })}</h2>
    <div class="facts-row">
      <span class="stat"><b class="num">${Number(c.open_ai_roles) >= 0 ? Number(c.open_ai_roles) : "?"}</b> open AI roles${Number(c.open_ai_roles) < 0 ? " (not counted)" : ""}</span>
      <span class="stat"><b class="num">${esc(fit.best ?? "–")}</b>/5 best fit${fit.angle ? ` (${esc(fit.angle)})` : ""}</span>
      <span class="pill st-${esc(c.status)}">${esc(STATUS[c.status] || c.status || "Unclear")}</span>
      ${shortSet.has(c.id) ? `<span class="pill star">${g("star", "sm")}Shortlist</span>` : ""}
    </div>
    ${c.what ? `<h3>What they do</h3>${brief(c.what)}` : ""}
    ${arr(c.ai_focus).length ? `<div class="tags">${arr(c.ai_focus).slice(0, 6).map((x) => `<span class="tagchip">${esc(str(x).replace(/\s*\(.*$/, ""))}</span>`).join("")}</div>` : ""}
    ${fit.why ? `<h3>Why it fits</h3>${brief(fit.why)}` : ""}
    ${list("How to approach", fit.approach)}
    ${list("Open roles", c.roles)}
    ${list("How they hire", c.how_they_hire)}
    ${pay.length ? `<h3>Pay</h3><ul class="blist">${pay.map((s) => `<li><b class="num">${esc(R.fmtNum(s.low))}${s.high && s.high !== s.low ? "–" + esc(R.fmtNum(s.high)) : ""} ${esc(s.currency || "")}</b> ${esc(s.period || "")} · ${esc(s.role || "")} ${badge(s.tag || R.normTag(s.confidence))}</li>`).join("")}</ul>` : ""}
    ${c.status_note ? `<h3>Status</h3>${brief(c.status_note)}` : ""}
    ${list("Risks", fit.risks)}${list("Red flags", c.red_flags)}
    <dl class="kv">${[["Size", c.size], ["Work mode", c.work_mode], ["Funding", c.funding], ["Kuwait", c.kuwait], ["Gulf", c.gulf], ["Stack", arr(c.stack).join(", ")]]
      .filter(([, v]) => v && v !== "unknown").map(([k, v]) => `<dt>${k}</dt><dd>${esc(R.stripTags(v)).slice(0, 400)}</dd>`).join("")}</dl>
    <p class="links">${c.website ? linkOut(c.website, "Website") : ""} ${c.careers_url ? linkOut(c.careers_url, "Careers") : ""}</p>
    ${Object.keys(known).length ? `<details class="more"><summary>More fields</summary>${generic(known)}</details>` : ""}
    <p class="sub">Checked ${esc(c.checked || "?")} · measured ${esc(c.measured_on || "?")}</p>`, { label: c.name });
}

export async function render(root, p, r, ctx) {
  const d = await store.json(`${p.id}/data.json`);
  if (!ctx.seq()) return;
  const companies = arr(d.companies).filter((c) => c && c.name);
  const shortlist = arr(d.shortlist);
  const shortSet = new Set();
  for (const s of shortlist) {
    const k = nameKey(s.name);
    const hit = companies.find((c) => nameKey(c.name) === k) || companies.find((c) => k.length >= 4 && (nameKey(c.name).startsWith(k) || k.startsWith(nameKey(c.name)) && nameKey(c.name).length >= 4));
    if (hit) { shortSet.add(hit.id); s._id = hit.id; }
  }
  const chaptersList = arr(d.chapters).filter((c) => c && c.file);

  if (r.sub === "ch") return chapter(root, p, chaptersList, +r.arg || 0);
  if (Array.isArray(d.collections)) return renderCollections(root, p, r, ctx, d);

  let tab = ctx.pref(`${p.id}.tab`, "start");
  if (!TABS.some((t) => t.v === tab)) tab = "start";
  const st = { short: !!ctx.pref(`${p.id}.short`, false), sort: ctx.pref(`${p.id}.sort`, "fit"), seg: ctx.pref(`${p.id}.seg`, ""), shown: 40,
    cur: ctx.pref(`${p.id}.cur`, "EGP"), level: ctx.pref(`${p.id}.level`, ""), payShown: 25, cat: "" };
  root.innerHTML = `<section class="rep"><p class="asof">As of <b>${esc(R.fmtDay(p.as_of))}</b>${d.meta?.counts?.organizations_checked ? ` · ${esc(d.meta.counts.organizations_checked)} organisations checked` : ""}</p>${segs(TABS, tab, "tab")}<div id="rep-body"></div></section>`;
  const body = $("#rep-body", root);

  const start = () => {
    const c = d.meta?.counts || {};
    const tiles = [["kept_as_ai_in_egypt", "AI organisations kept"], ["deep_open_ai_roles_total", "open AI roles (deep audits)"], ["deep_audited_kept", "deep audits"], ["with_kuwait_link_text", "mention Kuwait"]]
      .filter(([k]) => typeof c[k] === "number").map(([k, l]) => `<div class="tile"><b class="num">${esc(R.fmtNum(c[k]))}</b><span>${l}</span></div>`).join("");
    const rf = d.read_first || {};
    const extra = Object.fromEntries(Object.entries(d).filter(([k]) => !KNOWN.has(k)));
    body.innerHTML = `${tiles ? `<div class="tiles">${tiles}</div>` : ""}
      ${arr(rf.truths).length ? `<h2 class="sec-h">What is true</h2><ol class="numbered">${arr(rf.truths).map((t) => `<li>${brief(t)}</li>`).join("")}</ol>` : ""}
      ${arr(rf.do_this_week).length ? `<h2 class="sec-h">Do this week</h2><ol class="numbered">${arr(rf.do_this_week).map((t) => `<li>${brief(t)}</li>`).join("")}</ol>` : ""}
      ${shortlist.length ? `<h2 class="sec-h">Top of your shortlist</h2><ul class="clist">${shortlist.slice(0, 5).map((s) => `<li><button type="button" class="crow" data-cid="${esc(s._id || "")}" data-sl="${esc(s.rank)}">
        <span class="rank num">${esc(s.rank)}</span><span class="ct"><span class="ctitle">${esc(s.name)}</span><span class="csub">${esc(s.angle || "")} · score ${esc(s.score)}/10</span></span>${badge(s.tag)}</button></li>`).join("")}</ul>
        <button type="button" class="btn wide" data-act="all-short">See all ${shortlist.length} on the shortlist</button>` : ""}
      ${arr(rf.decisions).length || arr(rf.gap_summary).length ? `<details class="more"><summary>Decisions and gaps</summary>${generic({ decisions: rf.decisions, gaps: rf.gap_summary })}</details>` : ""}
      ${Object.keys(extra).length ? `<h2 class="sec-h">More in this report</h2>${Object.entries(extra).map(([k, v]) => `<details class="more"><summary>${esc(humanKey(k))}</summary>${generic(v)}</details>`).join("")}` : ""}`;
  };
  const read = () => {
    body.innerHTML = `<ul class="chlist">${chaptersList.map((c, i) => `<li><a class="chrow" href="#/p/${esc(p.id)}/ch/${i}">
      <span class="chn num">${esc(String(c.n ?? i).padStart(2, "0"))}</span>
      <span class="cht"><span class="chtitle">${esc(c.title)}</span>${c.headline ? `<span class="chsub">${esc(R.stripTags(c.headline).slice(0, 150))}${R.stripTags(c.headline).length > 150 ? "…" : ""}</span>` : ""}<span class="chmin num">${esc(c.minutes || 1)} min</span></span>${g("chev", "go")}</a></li>`).join("")}</ul>`;
  };
  const sorted = () => {
    let list = companies.filter((c) => (!st.short || shortSet.has(c.id)) && (!st.seg || c.segment === st.seg));
    const fit = (c) => Number(c.fit?.best) || 0;
    if (st.sort === "fit") list = list.slice().sort((a, b) => fit(b) - fit(a) || (b.open_ai_roles || 0) - (a.open_ai_roles || 0));
    else if (st.sort === "roles") list = list.slice().sort((a, b) => (b.open_ai_roles || 0) - (a.open_ai_roles || 0) || fit(b) - fit(a));
    else list = list.slice().sort((a, b) => a.name.localeCompare(b.name));
    return list;
  };
  const comps = () => {
    const segCount = new Map();
    for (const c of companies) segCount.set(c.segment, (segCount.get(c.segment) || 0) + 1);
    const list = sorted();
    body.innerHTML = `<div class="filters">
      <label class="switch"><input type="checkbox" data-act="short"${st.short ? " checked" : ""}><span class="track" aria-hidden="true"></span><span>Shortlist only <span class="cnt">${shortSet.size}</span></span></label>
      <p class="flabel">Sort</p>${chips([{ v: "fit", label: "Best fit" }, { v: "roles", label: "Open roles" }, { v: "name", label: "A–Z" }].map((x) => ({ ...x, on: st.sort === x.v })), { name: "sort" })}
      <p class="flabel">Kind</p>${chips([{ v: "", label: "All", on: !st.seg }, ...[...segCount].sort((a, b) => b[1] - a[1]).map(([s, n]) => ({ v: s, html: `${esc(SEG[s] || humanKey(s || "other"))} <span class="cnt">${n}</span>`, on: st.seg === s }))], { name: "seg", cls: "scroll" })}
    </div>
    <p class="lead-line"><b class="num">${list.length}</b> organisation${list.length === 1 ? "" : "s"}</p>
    <div class="ctable" role="table" aria-label="Companies">
      <div class="ch-row" role="row"><span role="columnheader">Name</span><span role="columnheader">Roles</span><span role="columnheader">Fit</span></div>
      ${list.slice(0, st.shown).map((c) => `<button type="button" class="crow2" role="row" data-cid="${esc(c.id)}">
        <span class="cn" role="cell"><span class="ctitle">${shortSet.has(c.id) ? g("star", "sm star") : ""}${esc(c.name)}</span><span class="csub">${esc(SEG[c.segment] || "")}${c.city ? ` · ${esc(String(c.city).replace(/\s*\(.*$/, ""))}` : ""} · <span class="st-${esc(c.status)}">${esc(STATUS[c.status] || "")}</span></span></span>
        <span class="cr num" role="cell">${Number(c.open_ai_roles) > 0 ? Number(c.open_ai_roles) : Number(c.open_ai_roles) === 0 ? "0" : "?"}</span>
        <span class="cf" role="cell"><span class="dots" aria-label="${Number(c.fit?.best) || 0} of 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= (Number(c.fit?.best) || 0) ? "on" : ""}"></i>`).join("")}</span>${badge(c.tag)}</span></button>`).join("")}
    </div>
    ${list.length > st.shown ? `<button type="button" class="btn wide" data-act="more-co">Show ${Math.min(40, list.length - st.shown)} more</button>` : ""}`;
  };
  const pay = () => {
    const rows = payRows(d);
    const curs = new Map();
    for (const x of rows) curs.set(x.cur, (curs.get(x.cur) || 0) + 1);
    if (!curs.has(st.cur)) st.cur = [...curs.keys()][0] || "EGP";
    const vis = rows.filter((x) => x.cur === st.cur && (!st.level || x.level === st.level)).sort((a, b) => (b.lo + b.hi) - (a.lo + a.hi));
    body.innerHTML = `<p class="lead-line">Pay a month, ${esc(st.cur)}. Yearly figures are divided by 12; hourly and per-task pay is left out.</p>
      <div class="filters">${chips([...curs].sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ v: c, html: `${esc(c)} <span class="cnt">${n}</span>`, on: st.cur === c })), { name: "cur", cls: "scroll" })}
      ${chips([{ v: "", label: "All levels", on: !st.level }, ...["Junior", "Mid", "Senior"].map((l) => ({ v: l, label: l, on: st.level === l }))], { name: "level" })}</div>
      <div class="card"><div class="plot bandwrap"></div></div>
      ${vis.length > st.payShown ? `<button type="button" class="btn wide" data-act="more-pay">Show ${Math.min(25, vis.length - st.payShown)} more of ${vis.length - st.payShown}</button>` : ""}
      <p class="hint">Bars: solid = Confirmed, lighter = Likely, outline = Unverified. Tap a row for its source.</p>`;
    const el = $(".bandwrap", body);
    const shown = vis.slice(0, st.payShown);
    el.innerHTML = shown.length ? C.bands(el, shown, { unit: st.cur + " a month" }) : `<p class="empty-note">No pay rows for this pick.</p>`;
    el.onclick = (e) => {
      const b = e.target.closest(".band");
      if (!b) return;
      const x = shown[+b.dataset.i], o = x.r;
      openSheet(`<p class="eyebrow">${esc(o.company || "")}</p><h2 class="sheet-h">${esc(o.role)}</h2>
        <p class="bigv"><span class="num">${esc(R.fmtNum(x.lo))}${x.hi !== x.lo ? "–" + esc(R.fmtNum(x.hi)) : ""}</span> <span class="when">${esc(x.cur)} a month</span> ${badge(x.tag, { word: true })}</p>
        <dl class="kv"><dt>As written</dt><dd class="num">${esc(R.fmtNum(o.low))}–${esc(R.fmtNum(o.high))} ${esc(o.currency)} · ${esc(o.period)}</dd><dt>Level</dt><dd>${esc(o.level || "–")}</dd>
        <dt>Gross or net</dt><dd>${esc(o.gross_or_net || "–")}</dd><dt>Source</dt><dd>${linkOut(o.source_url, o.source_name || "Source")}</dd><dt>Date</dt><dd>${esc(o.date || "–")}</dd></dl>`, { label: o.role });
    };
  };
  const people = () => {
    const e = d.engineers || {};
    const cats = new Map();
    for (const x of arr(e.people)) cats.set(x.category, (cats.get(x.category) || 0) + 1);
    const list = arr(e.people).filter((x) => !st.cat || x.category === st.cat);
    body.innerHTML = `${arr(e.key_numbers).length ? `<h2 class="sec-h">Key numbers</h2><div class="tiles kn">${arr(e.key_numbers).map((k) => `<div class="tile"><b class="num">${esc(str(k.value).replace(/\s*\(.*$/, ""))}</b><span>${esc(k.label)}</span><span class="tsub">${badge(k.tag || R.normTag(k.confidence))}${esc(str(k.value).match(/\(.*\)/)?.[0] || "")}</span></div>`).join("")}</div>` : ""}
      ${list.length || cats.size ? `<h2 class="sec-h">Engineers and researchers</h2>
      ${chips([{ v: "", label: "All", on: !st.cat }, ...[...cats].map(([c, n]) => ({ v: c, html: `${esc(humanKey(c || "other"))} <span class="cnt">${n}</span>`, on: st.cat === c }))], { name: "cat", cls: "scroll" })}
      <ul class="clist">${list.map((x, i) => `<li><button type="button" class="crow" data-pi="${arr(e.people).indexOf(x)}"><span class="ct"><span class="ctitle">${esc(x.name)}</span><span class="csub">${esc(str(x.org).replace(/\s*\((Likely|Confirmed|Guess)\)/g, "").slice(0, 70))}</span></span>${badge(x.tag || R.normTag(x.confidence))}</button></li>`).join("")}</ul>` : ""}`;
  };
  const show = () => ({ start, read, companies: comps, pay, people }[tab] || start)();
  show();

  root.addEventListener("change", (e) => { if (e.target.matches('[data-act="short"]')) { st.short = e.target.checked; ctx.setPref(`${p.id}.short`, st.short); st.shown = 40; comps(); } });
  root.addEventListener("click", (e) => {
    const seg = e.target.closest(".seg");
    if (seg) { tab = seg.dataset.v; ctx.setPref(`${p.id}.tab`, tab); $$(".seg", root).forEach((s) => { s.classList.toggle("on", s === seg); s.setAttribute("aria-selected", s === seg); }); show(); return; }
    const chip = e.target.closest(".chip");
    if (chip) {
      const grp = chip.closest("[data-group]")?.dataset.group, v = chip.dataset.v;
      if (grp === "sort") { st.sort = v; ctx.setPref(`${p.id}.sort`, v); comps(); }
      else if (grp === "seg") { st.seg = v; st.shown = 40; ctx.setPref(`${p.id}.seg`, v); comps(); }
      else if (grp === "cur") { st.cur = v; st.payShown = 25; ctx.setPref(`${p.id}.cur`, v); pay(); }
      else if (grp === "level") { st.level = v; st.payShown = 25; ctx.setPref(`${p.id}.level`, v); pay(); }
      else if (grp === "cat") { st.cat = v; people(); }
      return;
    }
    const row = e.target.closest("[data-cid]");
    if (row) {
      const c = companies.find((x) => x.id === row.dataset.cid);
      if (c) companySheet(c, shortSet);
      else { const s = shortlist.find((x) => String(x.rank) === row.dataset.sl); if (s) openSheet(`<h2 class="sheet-h">${esc(s.name)} ${badge(s.tag, { word: true })}</h2>${brief(s.why)}<h3>First step</h3>${brief(s.first_step)}`); }
      return;
    }
    const pr = e.target.closest("[data-pi]");
    if (pr) {
      const x = arr(d.engineers?.people)[+pr.dataset.pi];
      if (x) openSheet(`<p class="eyebrow">${esc(humanKey(x.category || ""))}</p><h2 class="sheet-h">${esc(x.name)} ${badge(x.tag || R.normTag(x.confidence), { word: true })}</h2>
        <p>${esc(x.role || "")}</p><dl class="kv"><dt>Organisation</dt><dd>${esc(x.org || "–")}</dd><dt>Based in</dt><dd>${esc(x.based_in || "–")}</dd><dt>Known for</dt><dd>${esc(x.notable_for || "–")}</dd><dt>Numbers</dt><dd>${esc(x.metrics || "–")}</dd></dl>
        <p class="links">${arr(x.urls).map((u) => linkOut(u)).join(" ")}</p>`, { label: x.name });
      return;
    }
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "all-short") { st.short = true; ctx.setPref(`${p.id}.short`, true); tab = "companies"; ctx.setPref(`${p.id}.tab`, tab); $$(".seg", root).forEach((s) => s.classList.toggle("on", s.dataset.v === tab)); comps(); }
    else if (act === "more-co") { st.shown += 40; comps(); }
    else if (act === "more-pay") { st.payShown += 25; pay(); }
  });
  let rw = innerWidth, t = 0;
  const onResize = () => { clearTimeout(t); t = setTimeout(() => { if (!root.isConnected) return removeEventListener("resize", onResize); if (Math.abs(innerWidth - rw) > 30 && tab === "pay") { rw = innerWidth; pay(); } }, 200); };
  addEventListener("resize", onResize);
}

async function chapter(root, p, list, i) {
  const c = list[i];
  if (!c) { root.innerHTML = `<p class="empty-note">No such chapter.</p>`; return; }
  const html = await store.text(`${p.id}/${c.file}`);
  const prev = list[i - 1], next = list[i + 1];
  root.innerHTML = `<article class="prose" lang="en"><p class="eyebrow">Chapter ${esc(c.n ?? i)} of ${list.length - 1} · ${esc(c.minutes || 1)} min</p><div class="prose-body"></div></article>
    <nav class="chnav">${prev ? `<a class="btn" href="#/p/${esc(p.id)}/ch/${i - 1}">${g("back")}<span>${esc(prev.title)}</span></a>` : "<span></span>"}
      ${next ? `<a class="btn primary" href="#/p/${esc(p.id)}/ch/${i + 1}"><span>${esc(next.title)}</span>${g("chev")}</a>` : ""}</nav>`;
  $(".prose-body", root).appendChild(sanitize(html));
}
