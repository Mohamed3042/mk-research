// The playbook view (Orbit, and any later product with the same files): the verdict, a positions x markets grid
// (tap a cell = that position's playbook for that market), industries and hiring drivers.
import * as R from "../rules.js";
import * as store from "../store.js";
import { esc, g, badge, segs, openSheet, generic, humanKey, brief, $, $$ } from "../ui.js";

const TABS = [{ v: "verdict", label: "Verdict" }, { v: "grid", label: "Grid" }, { v: "industries", label: "Industries" }, { v: "drivers", label: "Drivers" }];
const ORDER = ["EG", "SA", "AE", "KW", "QA", "OM", "BH", "RM"];
const TREND = { growing: "Growing", rising: "Growing", stable: "Stable", mixed: "Mixed", falling: "Falling", unknown: "Unclear" };
const MARKET_KNOWN = new Set(["key", "rank", "slug", "position", "market", "market_name", "trend", "demand", "postings", "applicants", "salary_entry", "salary_mid", "salary_senior",
  "mid_usd", "entry_usd", "nationalization", "licence", "ease", "ease_why", "confidence", "verdict", "checked", "tag"]);
const DETAIL = [["must_have", "Must have"], ["nice_to_have", "Nice to have"], ["certificates", "Certificates"], ["ats_en", "CV keywords (English)"], ["ats_ar", "CV keywords (Arabic)"],
  ["stages", "Hiring stages"], ["tests", "Tests"], ["channels", "Where to apply"], ["rejections", "Why people get rejected"], ["mistakes", "Common mistakes"],
  ["scams", "Scams to avoid"], ["success", "What works"], ["playbook_seeds", "Steps"], ["missing", "Not known yet"]];
const arr = (v) => (Array.isArray(v) ? v : []);
const one = (v) => (Array.isArray(v) ? v[0] || {} : v || {});
const shortPos = (s) => String(s || "").split(" (")[0].replace(/\s*\/\s*/g, " / ");

export const title = (p, r) => (r.sub === "cell" ? "Playbook" : p.short);

async function opt(p, name) { const path = `${p.id}/${name}`; return store.hasFile(path) ? store.json(path) : null; }

function block(label, text, { rtl = false } = {}) {
  if (!text) return "";
  return `<section class="pblock"><h3>${esc(label)}</h3>${rtl ? `<p dir="rtl" lang="ar" class="ar">${esc(text)}</p>` : brief(text)}</section>`;
}

function cellPage(root, p, D, key) {
  const c = D.cells.find((x) => x.key === key);
  if (!c) { root.innerHTML = `<p class="empty-note">This cell isn't in the data.</p>`; return; }
  const pos = D.positions.find((x) => x.slug === c.slug) || {};
  const det = D.details.find((x) => x.slug === c.slug) || {};
  const others = D.cells.filter((x) => x.slug === c.slug && x.key !== c.key);
  const extra = Object.fromEntries(Object.entries(c).filter(([k]) => !MARKET_KNOWN.has(k)));
  const detKnown = new Set(["slug", "position", ...DETAIL.map(([k]) => k)]);
  const detExtra = Object.fromEntries(Object.entries(det).filter(([k]) => !detKnown.has(k)));
  root.innerHTML = `<article class="playbook">
    <p class="eyebrow">${esc(c.market_name || c.market)}${pos.family ? ` · ${esc(pos.family)}` : ""}</p>
    <h2 class="pb-h">${esc(c.position)}</h2>
    <div class="tiles">
      <div class="tile"><b class="num">${esc(c.ease ?? "–")}<small>/5</small></b><span class="dots big" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= Math.round(Number(c.ease) || 0) ? "on" : ""}"></i>`).join("")}</span><span>How easy to get in</span></div>
      <div class="tile"><b>${esc(TREND[c.trend] || humanKey(c.trend || "–"))}</b><span>Trend</span></div>
      <div class="tile"><b class="num">${c.entry_usd ? "$" + esc(R.fmtNum(c.entry_usd)) : "–"}</b><span>Entry pay a month</span></div>
      <div class="tile"><b class="num">${c.mid_usd ? "$" + esc(R.fmtNum(c.mid_usd)) : "–"}</b><span>Mid pay a month</span></div>
    </div>
    <p class="trustline">${badge(c.tag, { word: true })} <span>Evidence: ${esc(c.confidence || "?")} · ${esc(c.checked || humanKey(c.verdict || ""))}</span></p>
    ${block("Why that ease", c.ease_why)}
    <h2 class="sec-h">The market</h2>
    ${block("Demand", c.demand)}${block("Postings", c.postings)}${block("Applicants", c.applicants)}
    ${block("Entry pay", c.salary_entry)}${block("Mid pay", c.salary_mid)}${block("Senior pay", c.salary_senior)}
    ${block("Nationality rules", c.nationalization)}${block("Licence", c.licence)}
    ${Object.keys(extra).length ? `<details class="more"><summary>More fields</summary>${generic(extra)}</details>` : ""}
    <h2 class="sec-h">The playbook</h2>
    ${DETAIL.map(([k, l]) => block(l, det[k], { rtl: k === "ats_ar" })).join("")}
    ${Object.keys(detExtra).length ? `<details class="more"><summary>More fields</summary>${generic(detExtra)}</details>` : ""}
    ${others.length ? `<h2 class="sec-h">Same job, other markets</h2><div class="chips wrap">${others.map((o) => `<a class="chip" href="#/p/${esc(p.id)}/cell/${encodeURIComponent(o.key)}">${esc(o.market_name || o.market)} <span class="cnt">${esc(o.ease ?? "–")}/5</span></a>`).join("")}</div>` : ""}
  </article>`;
}

export async function render(root, p, r, ctx) {
  const [answer, coverage, drivers, industries, details, cells, positions] = await Promise.all(
    ["answer.json", "coverage.json", "drivers.json", "industries.json", "position_details.json", "position_markets.json", "positions.json"].map((n) => opt(p, n)));
  if (!ctx.seq()) return;
  const D = { answer: one(answer), coverage: coverage || {}, drivers: arr(drivers), industries: arr(industries), details: arr(details), cells: arr(cells).filter((c) => c && c.key), positions: arr(positions) };
  if (r.sub === "cell") return cellPage(root, p, D, r.arg);
  const known = new Set(["answer.json", "coverage.json", "drivers.json", "industries.json", "position_details.json", "position_markets.json", "positions.json"]);
  const extraFiles = p.files.map((f) => f.path).filter((x) => !known.has(x.split("/").pop()) && x.endsWith(".json"));

  let tab = ctx.pref(`${p.id}.tab`, "verdict");
  if (!TABS.some((t) => t.v === tab)) tab = "verdict";
  root.innerHTML = `<section class="orbit"><p class="asof">As of <b>${esc(R.fmtDay(p.as_of))}</b></p>${segs(TABS, tab, "tab")}<div id="pb-body"></div></section>`;
  const body = $("#pb-body", root);

  const verdict = async () => {
    const a = D.answer, cv = D.coverage;
    const tiles = [["positions", "positions"], ["cells_total", "position × market cells"], ["cells_verified", "cells checked"], ["sources", "sources read"]]
      .filter(([k]) => typeof cv[k] === "number").map(([k, l]) => `<div class="tile"><b class="num">${esc(R.fmtNum(cv[k]))}</b><span>${l}</span></div>`).join("");
    const extra = await Promise.all(extraFiles.map(async (x) => `<details class="more"><summary>${esc(x.split("/").pop())}</summary>${generic(await store.json(x))}</details>`));
    const aKnown = new Set(["answer_short", "answer", "got_right", "missed"]);
    const aExtra = Object.fromEntries(Object.entries(a).filter(([k]) => !aKnown.has(k)));
    body.innerHTML = `<div class="verdict card">
        <p class="eyebrow">The answer</p>
        <p class="vshort">${esc(a.answer_short || "")}</p></div>
      ${a.got_right ? `<div class="card good"><h3>${g("up", "sm ev-up")}What it got right</h3>${brief(a.got_right)}</div>` : ""}
      ${a.missed ? `<div class="card miss"><h3>${g("down", "sm ev-down")}What it missed</h3>${brief(a.missed)}</div>` : ""}
      ${a.answer ? `<details class="more"><summary>The full answer</summary><p>${esc(a.answer)}</p></details>` : ""}
      ${Object.keys(aExtra).length ? generic(aExtra) : ""}
      ${tiles ? `<div class="tiles">${tiles}</div>` : ""}${extra.join("")}`;
  };
  const grid = () => {
    const mk = [...new Set(D.cells.map((c) => c.market))].sort((a, b) => (ORDER.indexOf(a) + 99) % 99 - (ORDER.indexOf(b) + 99) % 99 || a.localeCompare(b));
    const names = Object.fromEntries(D.cells.map((c) => [c.market, c.market_name || c.market]));
    const pos = D.positions.length ? D.positions.slice().sort((a, b) => (a.rank || 0) - (b.rank || 0)) : [...new Map(D.cells.map((c) => [c.slug, { slug: c.slug, position: c.position, rank: c.rank }])).values()];
    const at = new Map(D.cells.map((c) => [`${c.slug}:${c.market}`, c]));
    body.innerHTML = `<p class="lead-line">Each square: how easy it is to get in, 1 to 5. Tap one for the playbook.</p>
      <div class="gridwrap"><table class="pgrid-t">
        <thead><tr><th class="pos-h">Position</th>${mk.map((m) => `<th title="${esc(names[m])}" scope="col">${esc(m === "RM" ? "Remote" : m)}</th>`).join("")}</tr></thead>
        <tbody>${pos.map((x) => `<tr><th scope="row"><button type="button" class="poslink" data-pos="${esc(x.slug)}"><span class="num rk">${esc(x.rank ?? "")}</span>${esc(shortPos(x.position))}</button></th>${mk.map((m) => {
          const c = at.get(`${x.slug}:${m}`);
          return c ? `<td><a class="cell e${Math.round(Number(c.ease) || 0)} t-${R.tagLetter(c.tag).toLowerCase()}" href="#/p/${esc(p.id)}/cell/${encodeURIComponent(c.key)}" aria-label="${esc(shortPos(x.position))} in ${esc(names[m])}: ease ${esc(c.ease)} of 5, ${esc(c.trend)}">${esc(c.ease ?? "?")}<i class="tr tr-${esc(c.trend)}"></i></a></td>` : `<td><span class="cell none" aria-label="no data">·</span></td>`;
        }).join("")}</tr>`).join("")}</tbody></table></div>
      <div class="heat-legend"><span>hard</span>${[1, 2, 3, 4, 5].map((i) => `<i class="cell-sw e${i}">${i}</i>`).join("")}<span>easy</span></div>
      <p class="hint">A dashed square means thin or shaky evidence (Unverified).</p>`;
  };
  const inds = () => {
    const temp = (t) => `<span class="temp t-${esc(t)}">${esc(humanKey(t || "?"))}</span>`;
    body.innerHTML = `<ul class="cards">${D.industries.map((x, i) => `<li class="card ind">
      <h3>${esc(x.industry)}</h3>
      <p class="temps"><span>Egypt</span>${temp(x.temp_eg)}<span>Gulf</span>${temp(x.temp_gcc)}</p>
      ${brief(x.headline)}
      <details class="more"><summary>Why they hire, who is hiring</summary>
        ${block("Why they hire", x.why_hire)}${block("Roles going up", x.roles_up)}${block("Hiring now", x.hiring)}${block("Cutting", x.cutting)}
        ${x.top_driver ? `<p class="sub">Main driver: ${esc(humanKey(x.top_driver))}${x.researched ? ` · researched ${esc(x.researched)}` : ""}</p>` : ""}
        ${(() => { const k = new Set(["slug", "industry", "temp_eg", "temp_gcc", "headline", "why_hire", "roles_up", "hiring", "cutting", "top_driver", "researched"]); const e = Object.fromEntries(Object.entries(x).filter(([kk]) => !k.has(kk))); return Object.keys(e).length ? generic(e) : ""; })()}
      </details></li>`).join("")}</ul>`;
  };
  const drv = () => {
    body.innerHTML = `<p class="lead-line">What makes companies open jobs, biggest first.</p><ol class="cards numbered">${D.drivers.map((x) => `<li class="card">
      <h3>${esc(x.driver)} ${badge(x.tag || R.normTag(x.confidence))}</h3>${brief(x.explains, { tagged: false })}
      <details class="more"><summary>Where it is strongest, and the evidence</summary>${block("Strongest in", x.where_strongest)}${block("Evidence", x.evidence)}</details></li>`).join("")}</ol>`;
  };
  const show = () => ({ verdict, grid, industries: inds, drivers: drv }[tab] || verdict)();
  show();

  root.addEventListener("click", (e) => {
    const seg = e.target.closest(".seg");
    if (seg) { tab = seg.dataset.v; ctx.setPref(`${p.id}.tab`, tab); $$(".seg", root).forEach((s) => { s.classList.toggle("on", s === seg); s.setAttribute("aria-selected", s === seg); }); show(); return; }
    const pl = e.target.closest("[data-pos]");
    if (pl) {
      const x = D.positions.find((y) => y.slug === pl.dataset.pos);
      if (!x) return;
      openSheet(`<p class="eyebrow">${esc(x.family || "")}${x.title_ar ? ` · <span lang="ar" dir="rtl">${esc(x.title_ar)}</span>` : ""}</p><h2 class="sheet-h">${esc(x.position)}</h2>
        ${block("In short", x.headline)}${block("Best markets", x.best_markets)}${block("AI impact", x.ai_impact)}${block("Remote", x.remote_note)}
        <div class="chips wrap">${D.cells.filter((c) => c.slug === x.slug).map((c) => `<a class="chip" href="#/p/${esc(p.id)}/cell/${encodeURIComponent(c.key)}">${esc(c.market_name || c.market)} <span class="cnt">${esc(c.ease ?? "–")}/5</span></a>`).join("")}</div>`, { label: x.position });
    }
  });
}
