// The time-series view (Jobs, and any later product with the same files): a remembered year range, headline charts
// with events on their time axis, period cards, the events timeline, coverage and an explorer of the core series.
import * as R from "../rules.js";
import * as store from "../store.js";
import * as C from "../charts.js";
import { esc, g, badge, chips, segs, openSheet, generic, humanKey, linkOut, trustLegend, $, $$ } from "../ui.js";

export const PLACES = { EGY: "Egypt", SAU: "Saudi Arabia", ARE: "UAE", KWT: "Kuwait", QAT: "Qatar", OMN: "Oman", BHR: "Bahrain", WLD: "World", MENA: "MENA", GCC: "GCC" };
const place = (c) => PLACES[c] || c;
const DIRG = { up: "up", down: "down", mixed: "mixed" };
const HIRING = { up: "Hiring up", down: "Hiring down", mixed: "Mixed", unknown: "Unclear" };
const TABS = [{ v: "charts", label: "Charts" }, { v: "periods", label: "Periods" }, { v: "events", label: "Events" }, { v: "coverage", label: "Coverage" }, { v: "explore", label: "Explore" }];
const KNOWN_FILES = /\/(summary|key_series|events|coverage)\.json$|\/core\//;

export const title = (p, r) => (r.sub === "report" ? "Period report" : p.short);
export const actions = (p, r) => (r.sub === "report" ? "" : `<a class="btn primary sm" href="#/p/${esc(p.id)}/report" data-act="open-report">${g("report2")}<span>Report</span></a>`);

async function opt(path) { return store.hasFile(path) ? store.json(path) : null; }

// Everything the view needs, loaded once per data version.
export async function load(p) {
  const [summary, key, ev, cov] = await Promise.all([opt(`${p.id}/summary.json`), opt(`${p.id}/key_series.json`), opt(`${p.id}/events.json`), opt(`${p.id}/coverage.json`)]);
  // headline families first, so the nine charts get distinct hues; the rest follow in name order
  const families = [...new Set([...((key?.series || []).map((s) => s.family)), ...[...(summary?.families || []), ...(cov?.families || [])].sort()])];
  const series = (key?.series || []).filter((s) => Array.isArray(s.dates) && Array.isArray(s.values));
  const events = (ev?.events || []).filter((e) => e && e.date).map((e) => ({ ...e, tag: R.TAGS.includes(e.tag) ? e.tag : "Unverified" }));
  const minY = R.year(p.date_min || series[0]?.dates[0] || "2000"), maxY = R.year(p.date_max || new Date().toISOString());
  const extra = p.files.map((f) => f.path).filter((x) => !KNOWN_FILES.test(x));
  return { summary, series, events, cov, families, minY, maxY, extra };
}

export function getRange(p, D, pref) {
  return R.clampRange(pref(`${p.id}.range`, { from: Math.max(D.minY, D.maxY - 6), to: D.maxY }), D.minY, D.maxY);
}
export function filteredEvents(D, range, f, confirmedOnly) {
  return D.events.filter((e) => R.inRange(e.date, range) && (!confirmedOnly || e.tag === "Confirmed")
    && (!f.country || e.country === f.country) && (!f.hiring || e.hiring === f.hiring) && (!f.category || e.category === f.category));
}
export const hueOf = (D, fam) => R.familyHue(fam, D.families);
export const withPts = (D, s, range, confirmedOnly) => ({ ...s, hue: hueOf(D, s.family), pts: R.slice(s, range, confirmedOnly) });

export function periodCard(s, st, { compact = false } = {}) {
  const cell = (k, p, extra = "") => `<div class="pc"><span class="k">${k}</span><span class="v num">${p ? esc(R.fmtVal(p.v, s.unit)) : "–"}${p ? badge(p.tag) : ""}</span><span class="d">${p ? esc(R.fmtDate(p.d, s.freq)) : ""}${extra}</span></div>`;
  if (!st) return `<article class="period s${s.hue}"><h3>${esc(s.label)}</h3><p class="sub">${esc(s.unit)}</p><p class="faint">No values in this range.</p></article>`;
  const dir = st.change > 0 ? "up" : st.change < 0 ? "down" : "flat";
  return `<article class="period s${s.hue}${compact ? " compact" : ""}" data-series="${esc(s.id)}">
    <header><h3>${esc(s.label)}</h3><p class="sub">${esc(s.unit)}</p></header>
    <div class="pgrid">
      ${cell("Start", st.start)}${cell("End", st.end)}
      <div class="pc change ${dir}"><span class="k">Change</span><span class="v num">${esc(R.fmtChange(st))}</span><span class="d">${st.n} value${st.n === 1 ? "" : "s"}</span></div>
      ${cell("High", st.hi)}${cell("Low", st.lo)}
    </div></article>`;
}

function rangeBar(p, D, range, confirmedOnly) {
  const pre = R.presets(D.minY, D.maxY);
  return `<div class="rangebar">
    <div class="range-top"><p class="range-label num" aria-live="polite">${esc(R.fmtYears(range))}</p>
      <label class="switch"><input type="checkbox" data-act="confirmed"${confirmedOnly ? " checked" : ""}><span class="track" aria-hidden="true"></span><span>Confirmed only</span></label></div>
    ${chips(pre.map((x) => ({ v: `${x.from}-${x.to}`, label: x.label, on: x.from === range.from && x.to === range.to })), { name: "preset", cls: "presets" })}
    <div class="dual" data-min="${D.minY}" data-max="${D.maxY}">
      <div class="dual-track"><div class="dual-fill"></div></div>
      <input type="range" min="${D.minY}" max="${D.maxY}" step="1" value="${range.from}" aria-label="From year" data-end="from">
      <input type="range" min="${D.minY}" max="${D.maxY}" step="1" value="${range.to}" aria-label="To year" data-end="to">
      <div class="dual-ends num"><span>${D.minY}</span><span>${D.maxY}</span></div>
    </div></div>`;
}
function setFill(root) {
  const d = $(".dual", root);
  if (!d) return;
  const [a, b] = $$("input", d).map((i) => +i.value);
  const min = +d.dataset.min, max = +d.dataset.max;
  const fill = $(".dual-fill", d);
  fill.style.left = `${((Math.min(a, b) - min) / (max - min || 1)) * 100}%`;
  fill.style.right = `${100 - ((Math.max(a, b) - min) / (max - min || 1)) * 100}%`;
}

function eventSheet(D, ids) {
  const list = ids.map((id) => D.events.find((e) => e.id === id)).filter(Boolean);
  openSheet(`<h2 class="sheet-h">${list.length === 1 ? "Event" : `${list.length} events`}</h2>${list.map((e) => `
    <article class="evcard">
      <p class="evmeta"><span class="num">${esc(R.fmtDay(e.date))}</span> · ${esc(place(e.country))} · ${esc(humanKey(e.category))}</p>
      <h3>${esc(e.title)}</h3>
      <p class="evdir ${esc(e.hiring)}">${g(DIRG[e.hiring] || "dot", "sm")}${esc(HIRING[e.hiring] || e.hiring)}${e.seeking && e.seeking !== "unknown" ? ` · job seeking ${esc(e.seeking)}` : ""} ${badge(e.tag, { word: true })}</p>
      ${e.sectors?.length ? `<p class="sub">Sectors: ${esc(e.sectors.map(humanKey).join(", "))}</p>` : ""}
      ${e.roles?.length ? `<p class="sub">Roles: ${esc(e.roles.map(humanKey).join(", "))}</p>` : ""}
      ${e.url ? `<p>${linkOut(e.url, "Source")}</p>` : ""}
    </article>`).join("")}`, { label: "Events" });
}

function seriesSheet(D, s, range0, confirmedOnly, evs0) {
  const inside = s.dates.some((d) => R.inRange(d, range0));
  const range = inside ? range0 : { from: R.year(s.dates[0]), to: R.year(s.dates[s.dates.length - 1]) };
  const evs = inside ? evs0 : D.events.filter((e) => R.inRange(e.date, range) && (!confirmedOnly || e.tag === "Confirmed"));
  const ss = withPts(D, s, range, confirmedOnly);
  const crude = !s.note || s.note.toLowerCase().startsWith(String(s.label).toLowerCase().slice(0, 20));
  const body = openSheet(`<h2 class="sheet-h">${esc(s.label)}</h2>
    <p class="sub">${esc([place(s.country), s.unit, s.family].filter(Boolean).join(" · "))}</p>
    ${inside ? "" : `<p class="notice">No values in ${esc(R.fmtYears(range0))}. Showing its own years, ${esc(R.fmtYears(range))}.</p>`}
    <div class="plot sheet-plot"></div>
    ${periodCard(ss, R.periodStats(s, range, confirmedOnly))}
    ${crude ? "" : `<p class="note">${esc(s.note)}</p>`}
    ${s.source ? `<p class="sub">Source: ${esc(s.source)}</p>` : ""}
    <p class="sub mono">${esc(s.id)}</p>`, { label: s.label });
  const el = $(".sheet-plot", body);
  requestAnimationFrame(() => {
    el.innerHTML = C.line(el, ss, { range, events: evs });
    C.bindLine(el, ss, { onEvents: (ids) => eventSheet(D, ids) });
  });
}

export async function render(root, p, r, ctx) {
  const D = await load(p);
  if (!ctx.seq()) return;
  if (r.sub === "report") { const m = await import("./print.js"); return m.render(root, p, D, ctx); }
  let range = getRange(p, D, ctx.pref);
  let confirmedOnly = !!ctx.pref(`${p.id}.confirmed`, false);
  let tab = ctx.pref(`${p.id}.tab`, "charts");
  if (!TABS.some((t) => t.v === tab)) tab = "charts";
  const evf = { country: "", hiring: "", category: "", ...ctx.pref(`${p.id}.evf`, {}) };
  let fam = ctx.pref(`${p.id}.fam`, "");
  let query = "", shown = 30;
  let core = null;

  root.innerHTML = `<section class="ts">${rangeBar(p, D, range, confirmedOnly)}${segs(TABS, tab, "tab")}<div class="ts-body" id="ts-body"></div></section>`;
  setFill(root);
  const body = $("#ts-body", root);

  const charts = () => {
    const evs = filteredEvents(D, range, evf, confirmedOnly);
    body.innerHTML = `<div class="cgrid">${D.series.map((s, i) => {
      const ss = withPts(D, s, range, confirmedOnly);
      const st = R.periodStats(s, range, confirmedOnly);
      return `<article class="ccard s${ss.hue}"><header><h3>${esc(s.label)}</h3><p class="sub">${esc(s.unit)}</p></header>
        ${st ? `<p class="bigv"><span class="num">${esc(R.fmtVal(st.end.v, s.unit))}</span>${badge(st.end.tag)}<span class="when">${esc(R.fmtDate(st.end.d, s.freq))}</span><span class="delta ${st.change > 0 ? "up" : st.change < 0 ? "down" : ""} num">${esc(R.fmtChange(st))}</span></p>` : ""}
        <div class="plot" data-i="${i}"></div></article>`;
    }).join("")}</div>
    <p class="hint">${g("up", "sm ev-up")} hiring up ${g("down", "sm ev-down")} hiring down ${g("mixed", "sm ev-mixed")} mixed ${g("dot", "sm")} unclear · tap a mark for the event, a line for its value</p>
    ${D.extra.length ? `<details class="more"><summary>More files in this product</summary><div data-extra></div></details>` : ""}`;
    for (const el of $$(".plot", body)) {
      const ss = withPts(D, D.series[+el.dataset.i], range, confirmedOnly);
      el.innerHTML = C.line(el, ss, { range, events: evs });
      C.bindLine(el, ss, { onEvents: (ids) => eventSheet(D, ids) });
    }
    const ex = $("[data-extra]", body);
    if (ex) Promise.all(D.extra.map(async (x) => `<h3>${esc(x.split("/").pop())}</h3>${x.endsWith(".json") ? generic(await store.json(x)) : ""}`)).then((h) => { ex.innerHTML = h.join(""); });
  };
  const periods = () => {
    body.innerHTML = `<p class="lead-line">From the first to the last value inside <b class="num">${esc(R.fmtYears(range))}</b>${confirmedOnly ? ", Confirmed values only" : ""}.</p>
      <div class="pgrid-wrap">${D.series.map((s) => periodCard(withPts(D, s, range, confirmedOnly), R.periodStats(s, range, confirmedOnly))).join("")}</div>${trustLegend()}`;
  };
  const eventsTab = () => {
    const inR = D.events.filter((e) => R.inRange(e.date, range) && (!confirmedOnly || e.tag === "Confirmed"));
    const count = (k) => { const m = new Map(); for (const e of inR) m.set(e[k], (m.get(e[k]) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
    const list = filteredEvents(D, range, evf, confirmedOnly).slice().reverse();
    const byYear = new Map();
    for (const e of list) { const y = R.year(e.date); if (!byYear.has(y)) byYear.set(y, []); byYear.get(y).push(e); }
    body.innerHTML = `<div class="filters">
      <p class="flabel">Where</p>${chips([{ v: "", label: "All", on: !evf.country }, ...count("country").map(([c, n]) => ({ v: c, html: `${esc(place(c))} <span class="cnt">${n}</span>`, on: evf.country === c }))], { name: "country", cls: "scroll" })}
      <p class="flabel">Hiring</p>${chips([{ v: "", label: "All", on: !evf.hiring }, ...["up", "down", "mixed", "unknown"].map((h) => ({ v: h, label: HIRING[h], on: evf.hiring === h }))], { name: "hiring", cls: "scroll" })}
      <p class="flabel">Kind</p>${chips([{ v: "", label: "All", on: !evf.category }, ...count("category").map(([c, n]) => ({ v: c, html: `${esc(humanKey(c))} <span class="cnt">${n}</span>`, on: evf.category === c }))], { name: "category", cls: "scroll" })}
    </div>
    <p class="lead-line"><b class="num">${list.length}</b> event${list.length === 1 ? "" : "s"} in ${esc(R.fmtYears(range))}</p>
    ${[...byYear].map(([y, es]) => `<h3 class="yhead num">${y}</h3><ul class="evlist">${es.map((e) => `<li><button type="button" class="evrow" data-ev="${esc(e.id)}">
      <span class="evg ${esc(e.hiring)}">${g(DIRG[e.hiring] || "dot", "sm")}</span>
      <span class="evt"><span class="evtitle">${esc(e.title)}</span><span class="evsub num">${esc(R.fmtDay(e.date))} · ${esc(place(e.country))}</span></span>${badge(e.tag)}</button></li>`).join("")}</ul>`).join("") || `<p class="empty-note">No events match. Tap All to widen.</p>`}`;
  };
  const coverage = () => {
    if (!D.cov) { body.innerHTML = `<p class="empty-note">No coverage table in this product.</p>`; return; }
    body.innerHTML = `<p class="lead-line">How complete each family is, year by year. Darker = more of the expected values are there.</p>
      <div class="card heat-card"><div class="plot heatwrap"></div><p class="readline num" aria-live="polite">Tap a square for its numbers.</p>
      <div class="heat-legend"><span>none</span>${[1, 2, 3, 4, 5].map((i) => `<i class="hc h${i}"></i>`).join("")}<span>full</span></div></div>
      ${D.cov.note ? `<p class="sub">${esc(D.cov.note)}</p>` : ""}`;
    const el = $(".heatwrap", body);
    el.innerHTML = C.heatmap(el, D.cov, range);
    el.addEventListener("click", (e) => {
      const c = e.target.closest("[data-cell]");
      if (!c) return;
      $$(".hc.sel", el).forEach((x) => x.classList.remove("sel"));
      c.classList.add("sel");
      const [f, y, n, s] = c.dataset.cell.split("|");
      $(".readline", body).textContent = `${f}, ${y}: ${n} series${s !== "" ? `, ${s}% of expected values` : ", no values"}`;
    });
  };
  const explore = async () => {
    if (!core) {
      body.innerHTML = `<div class="loading"><div class="spinner"></div></div>`;
      const paths = p.files.map((f) => f.path).filter((x) => x.startsWith(`${p.id}/core/`));
      const parts = await Promise.all(paths.map((x) => store.json(x)));
      core = parts.flatMap((x) => x.series || []).filter((s) => Array.isArray(s.dates));
      if (!ctx.seq()) return;
    }
    const fams = [...new Set(core.map((s) => s.family))].sort();
    const q = query.trim().toLowerCase();
    const list = core.filter((s) => (!fam || s.family === fam) && (!q || `${s.label} ${s.id} ${s.country} ${s.unit} ${place(s.country)}`.toLowerCase().includes(q)));
    const has = (s) => s.dates.some((d) => R.inRange(d, range));
    list.sort((a, b) => has(b) - has(a));
    const rows = list.slice(0, shown).map((s) => {
      const ss = withPts(D, s, range, confirmedOnly);
      const last = ss.pts[ss.pts.length - 1];
      return `<li><button type="button" class="srow s${ss.hue}" data-sid="${esc(s.id)}">
        <span class="st"><span class="stitle">${esc(s.label)}</span><span class="ssub">${esc(place(s.country))} · ${esc(s.unit)}</span></span>
        ${C.spark(ss.pts, ss.hue)}
        <span class="sv num">${last ? esc(R.fmtVal(last.v, s.unit)) + badge(last.tag) : `<span class="faint small">${esc(R.year(s.dates[0]))}–${esc(R.year(s.dates[s.dates.length - 1]))}</span>`}</span></button></li>`;
    }).join("");
    const head = $(".explore-head", body);
    const html = `<ul class="slist">${rows || `<li class="empty-note">Nothing matches. Clear the search or pick All.</li>`}</ul>
      ${list.length > shown ? `<button type="button" class="btn wide" data-act="more">Show ${Math.min(30, list.length - shown)} more of ${list.length - shown}</button>` : ""}`;
    if (head) { $(".explore-count", body).textContent = `${list.length} series`; $(".explore-list", body).innerHTML = html; return; }
    body.innerHTML = `<div class="explore-head">
        ${chips([{ v: "", label: "All", on: !fam }, ...fams.map((f) => ({ v: f, label: R.shortFamily(f), on: fam === f }))], { name: "fam", cls: "scroll" })}
        <label class="search">${g("search")}<input type="search" placeholder="Search (optional)" aria-label="Search the core series" autocomplete="off" spellcheck="false" enterkeyhint="search" value="${esc(query)}"></label>
        <p class="lead-line"><b class="explore-count num">${list.length} series</b> · last value inside ${esc(R.fmtYears(range))}</p></div>
      <div class="explore-list">${html}</div>`;
    $(".search input", body).addEventListener("input", (e) => { query = e.target.value; shown = 30; explore(); });
  };
  const show = () => ({ charts, periods, events: eventsTab, coverage, explore }[tab] || charts)();
  show();

  const apply = (next) => {
    range = R.clampRange(next, D.minY, D.maxY);
    ctx.setPref(`${p.id}.range`, range);
    const bar = $(".rangebar", root);
    bar.outerHTML = rangeBar(p, D, range, confirmedOnly);
    setFill(root);
    bindRange();
    show();
  };
  const bindRange = () => {
    const d = $(".dual", root);
    $$("input[type=range]", d).forEach((inp) => {
      inp.addEventListener("input", () => {
        const [a, b] = $$("input[type=range]", d).map((i) => +i.value);
        $(".range-label", root).textContent = R.fmtYears({ from: Math.min(a, b), to: Math.max(a, b) });
        setFill(root);
      });
      inp.addEventListener("change", () => { const [a, b] = $$("input[type=range]", d).map((i) => +i.value); apply({ from: Math.min(a, b), to: Math.max(a, b) }); });
    });
  };
  bindRange();

  root.addEventListener("change", (e) => {
    if (e.target.matches('[data-act="confirmed"]')) { confirmedOnly = e.target.checked; ctx.setPref(`${p.id}.confirmed`, confirmedOnly); show(); }
  });
  root.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (chip) {
      const grp = chip.closest("[data-group]")?.dataset.group;
      const v = chip.dataset.v;
      if (grp === "preset") { const [a, b] = v.split("-").map(Number); apply({ from: a, to: b }); return; }
      if (["country", "hiring", "category"].includes(grp)) { evf[grp] = v; ctx.setPref(`${p.id}.evf`, evf); eventsTab(); return; }
      if (grp === "fam") { fam = v; shown = 30; ctx.setPref(`${p.id}.fam`, fam); $$('[data-group="fam"] .chip', root).forEach((c) => { c.classList.toggle("on", c === chip); c.setAttribute("aria-pressed", c === chip); }); explore(); return; }
    }
    const seg = e.target.closest(".seg");
    if (seg) {
      tab = seg.dataset.v; ctx.setPref(`${p.id}.tab`, tab);
      $$(".seg", root).forEach((s) => { s.classList.toggle("on", s === seg); s.setAttribute("aria-selected", s === seg); });
      show(); return;
    }
    const ev = e.target.closest(".evrow");
    if (ev) { eventSheet(D, [ev.dataset.ev]); return; }
    const sr = e.target.closest(".srow");
    if (sr) { const s = core.find((x) => x.id === sr.dataset.sid); if (s) seriesSheet(D, s, range, confirmedOnly, filteredEvents(D, range, evf, confirmedOnly)); return; }
    if (e.target.closest('[data-act="more"]')) { shown += 30; explore(); }
  });
  let rw = innerWidth, t = 0;
  const onResize = () => { clearTimeout(t); t = setTimeout(() => { if (!root.isConnected) return removeEventListener("resize", onResize); if (Math.abs(innerWidth - rw) > 30) { rw = innerWidth; if (tab === "charts" || tab === "coverage") show(); } }, 200); };
  addEventListener("resize", onResize);
}
