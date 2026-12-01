// The report view for products whose data.json declares `collections` (AI creators + market, and later ones):
// tabs from data.tabs (a chapter shown inline, the chapter list, per-platform tops, one tab per collection). Each
// collection is a table you sort by tapping a column, narrow with filter chips and a search box, and a card per row
// that shows every field: lists of objects as small tables, lists of strings as bullets, https links as links.
// Nothing from the data is ever inserted unescaped; only https: addresses become <a>.
import * as R from "../rules.js";
import * as store from "../store.js";
import { sanitize } from "../sanitize.js";
import { esc, g, badge, chips, segs, openSheet, humanKey, $, $$ } from "../ui.js";

const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (typeof v === "string" ? v : v == null ? "" : String(v));
const TAG_RANK = { Confirmed: 3, Likely: 2, Unverified: 1 };
const FOLLOW = /(followers|subscribers|members)$/i;
const SCORE = /_1to5$/;
const SKIP = new Set(["id", "name", "tag", "country_short", "deep_audit", "lens_count", "audit_id", "audit_kind", "audited"]);
const LABELS = { he_has_they_lack: "He has, they lack", they_have_he_lacks: "They have, he lacks", biggest_followers: "Followers (biggest platform)",
  total_followers: "Followers (all platforms)", total_followers_audit: "Followers (audit's own total)", rival_of: "Rival of", alive_2026: "Alive in 2026",
  egypt_usable: "Usable from Egypt", free_or_trial: "Free or trial", verdict: "Re-check verdict", rechecked: "Re-checked",
  steal_for_mohamed: "Steal for Mohamed", avoid_for_mohamed: "Avoid for Mohamed", implications_for_mohamed: "What it means for Mohamed",
  from_verify: "Re-check", source_url: "Source", url: "Link", evidence_urls: "Evidence", lenses: "Found by lenses", times_found: "Times found" };
const VERDICT = { solid: "Solid", minor_fixes: "Minor fixes", major_fixes: "Major fixes", not_verified: "Not re-checked" };
const REGION_OK = { World: () => true, "Arab world": (r) => r === "Arab world" || r === "Egypt", Egypt: (r) => r === "Egypt" };
const TOP_LABELS = { note: "Re-check note" }; // what a top-level field means; inside a row, "note" is just a note
// own keys only: a data value like "constructor" must not reach Object.prototype
const own = (m, k) => (Object.hasOwn(m, k) ? m[k] : undefined);
const topLabel = (k) => own(TOP_LABELS, k) || label(k);
const label = (k) => own(LABELS, k) || humanKey(String(k).replace(SCORE, "")).replace(/\bmohamed\b/i, "Mohamed");
const word = (field, v) => (field === "tag" ? str(v) : field === "verdict" ? own(VERDICT, v) || humanKey(str(v) || "unknown") : str(v) || "–");

// ---------- safe text ----------
const URL_RE = /(https?:\/\/[^\s<>"'`]+)/g;
function link(u, text) {
  return `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(text ?? u.replace(/^https:\/\/(www\.)?/, "").slice(0, 48))}${g("external", "sm")}</a>`;
}
// Text with any https address inside turned into a link; http:, javascript: and everything else stay text.
export function linkify(s) {
  return str(s).split(URL_RE).map((part, i) => {
    if (i % 2 === 0) return esc(part);
    let u = part, tail = "";
    const n = (re) => (u.match(re) || []).length;
    for (;;) {
      const ch = u.slice(-1);
      if (ch && (/[.,;:!?'"]/.test(ch) || (ch === ")" && n(/\(/g) < n(/\)/g)) || (ch === "]" && n(/\[/g) < n(/\]/g)))) { tail = ch + tail; u = u.slice(0, -1); }
      else break;
    }
    return (R.isHttps(u) ? link(u) : esc(u)) + esc(tail);
  }).join("");
}
const scoreDots = (n) => `<span class="dots" aria-label="${Number(n) || 0} of 5">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= (Number(n) || 0) ? "on" : ""}"></i>`).join("")}</span>`;

// ---------- one value, any shape ----------
function scalarHtml(k, v, cell = false) {
  if (FOLLOW.test(k) && (v == null || v === "" || (typeof v === "number" && v < 0))) return '<span class="faint">?</span>';
  if (v == null || v === "") return '<span class="faint">–</span>';
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "number") {
    if (FOLLOW.test(k) || /views/.test(k)) return `<span class="num">${esc(R.fmtFollowers(v))}</span>`;
    if (SCORE.test(k)) return `${scoreDots(v)} <span class="num">${esc(v)}/5</span>`;
    return `<span class="num">${esc(R.fmtNum(v))}</span>`;
  }
  if (k === "tag" && R.TAGS.includes(v)) return badge(v, { word: !cell });
  if (k === "verdict") return esc(own(VERDICT, v) || v);
  const s = str(v);
  if (R.isHttps(s)) return link(s.trim());
  return `<span dir="auto">${linkify(s)}</span>`;
}
const ORDER = ["platform", "name", "plan", "item", "claim", "label", "followers", "tag", "confidence", "handle", "url", "views", "value", "price", "my_value", "audit_value", "status", "measured_on", "date"];
// A list of objects: the short fields as a small table; long text and nested fields of each row listed under it,
// so the table stays readable on a phone and every field is still there.
function tableHtml(k, rows, depth) {
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  keys.sort((a, b) => (ORDER.indexOf(a) < 0 ? 99 : ORDER.indexOf(a)) - (ORDER.indexOf(b) < 0 ? 99 : ORDER.indexOf(b)));
  const isLong = (v) => (typeof v === "string" && v.length > 48 && !R.isHttps(v)) || (v && typeof v === "object");
  const long = keys.filter((c) => rows.some((r) => isLong(r[c])));
  const short = keys.filter((c) => !long.includes(c));
  const head = short[0] || keys[0];
  const rowName = (r, i) => str(r[head] ?? "").slice(0, 60) || `#${i + 1}`;
  const table = short.length ? `<div class="tw xt"><table><thead><tr>${short.map((c) => `<th>${esc(label(c))}</th>`).join("")}</tr></thead><tbody>${rows.map((r) =>
    `<tr>${short.map((c) => `<td>${valueHtml(c, r[c], depth + 1, true)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : "";
  const notes = long.length ? `<ul class="xnotes">${rows.map((r, i) => {
    const parts = long.filter((c) => r[c] != null && r[c] !== "" && !(Array.isArray(r[c]) && !r[c].length));
    return parts.length ? `<li><b dir="auto">${esc(rowName(r, i))}</b>${parts.map((c) => `<div class="xn"><span class="xnk">${esc(label(c))}</span> ${valueHtml(c, r[c], depth + 1, true)}</div>`).join("")}</li>` : "";
  }).join("")}</ul>` : "";
  return table + notes;
}
export function valueHtml(k, v, depth = 0, inCell = false) {
  if (v == null || typeof v !== "object") return inCell || typeof v !== "string" || v.length < 90 ? scalarHtml(k, v, inCell) : `<p dir="auto">${linkify(v)}</p>`;
  if (Array.isArray(v)) {
    if (!v.length) return '<span class="faint">none</span>';
    const objs = v.filter((x) => x && typeof x === "object" && !Array.isArray(x));
    const flat = v.filter((x) => !(x && typeof x === "object" && !Array.isArray(x)));
    let out = "";
    if (flat.length) out += `<ul class="blist">${flat.map((x) => `<li dir="auto">${Array.isArray(x) ? valueHtml(k, x, depth + 1, inCell) : R.isHttps(str(x)) ? link(str(x).trim()) : typeof x === "number" ? scalarHtml(k, x) : linkify(x)}</li>`).join("")}</ul>`;
    if (objs.length) out += depth > 2 ? `<ul class="blist">${objs.map((o) => `<li dir="auto">${esc(Object.entries(o).map(([a, b]) => `${label(a)}: ${typeof b === "object" ? JSON.stringify(b) : b}`).join(" · "))}</li>`).join("")}</ul>` : tableHtml(k, objs, depth);
    return out;
  }
  const entries = Object.entries(v).filter(([, x]) => x != null && x !== "");
  if (!entries.length) return '<span class="faint">–</span>';
  return `<dl class="kv">${entries.map(([a, b]) => `<dt>${esc(label(a))}</dt><dd>${valueHtml(a, b, depth + 1, inCell)}</dd>`).join("")}</dl>`;
}

// ---------- rows ----------
function cellHtml(col, it) {
  const v = it[col.key];
  if (col.kind === "followers") return `<span class="num">${esc(R.fmtFollowers(typeof v === "number" ? v : null))}</span>`;
  if (col.kind === "tag") return badge(v);
  if (col.kind === "score") return typeof v === "number" ? scoreDots(v) : '<span class="faint">?</span>';
  if (col.kind === "number") return typeof v === "number" ? `<span class="num">${esc(R.fmtNum(v))}</span>` : '<span class="faint">–</span>';
  let s = col.key === "verdict" ? word("verdict", v) : typeof v === "object" && v ? JSON.stringify(v) : str(v);
  if (col.clip && s.length > col.clip) s = s.slice(0, col.clip).replace(/\s+\S*$/, "") + "…";
  return `<span dir="auto">${esc(s || "–")}</span>`;
}
function subLine(fields, it) {
  return arr(fields).map((f) => it[f]).filter((x) => x != null && x !== "" && x !== "?" && typeof x !== "object").map((x) => str(x).replace(/\s*\(.*$/, "").slice(0, 60)).join(" · ");
}
function rowsHtml(c, list) {
  const [first, ...rest] = c.columns;
  return list.map((it) => `<button type="button" class="xrow" data-c="${esc(c.id)}" data-id="${esc(it.id)}">
    <span class="xc xname"><span class="ctitle" dir="auto">${first.key === "name" ? esc(it.name) : cellHtml(first, it)}</span>${first.sub ? `<span class="csub" dir="auto">${esc(subLine(first.sub, it))}</span>` : ""}</span>
    ${rest.map((col) => `<span class="xc k-${esc(col.kind || "text")}${col.wide ? " wide" : ""}">${cellHtml(col, it)}</span>`).join("")}</button>`).join("");
}

// ---------- the view ----------
export async function render(root, p, r, ctx, d) {
  const colls = arr(d.collections).filter((c) => c && c.id && arr(c.columns).length);
  const byId = new Map(colls.map((c) => [c.id, c]));
  const chaptersList = arr(d.chapters).filter((c) => c && c.file);
  const tabs = arr(d.tabs).length ? arr(d.tabs).filter((t) => t.kind !== "collection" || byId.has(t.id))
    : [...(chaptersList.length ? [{ id: "chapters", label: "Chapters", kind: "chapters" }] : []), ...colls.map((c) => ({ id: c.id, label: c.tab || c.title, kind: "collection" }))];
  let tab = ctx.pref(`${p.id}.tab`, tabs[0]?.id);
  if (!tabs.some((t) => t.id === tab)) tab = tabs[0]?.id;
  const cache = new Map();
  const items = async (c) => {
    if (!cache.has(c.id)) cache.set(c.id, arr(c.items).length || !c.file ? arr(c.items) : arr(await store.json(`${p.id}/${c.file}`)));
    return cache.get(c.id);
  };
  const st = {};
  // prefs keep only field names (sort column, tops platform), never values from the data: filters live in memory
  const stateOf = (c) => {
    if (st[c.id]) return st[c.id];
    let sort = ctx.pref(`${p.id}.${c.id}.sort`, null);
    if (!sort || !c.columns.some((x) => x.key === sort.key)) sort = c.sort || { key: c.columns[c.columns.length - 1].key, dir: "desc" };
    return (st[c.id] = { sort, f: {}, q: "", shown: 60 });
  };
  const tops = { plat: ctx.pref(`${p.id}.tops.plat`, "youtube"), reg: ctx.pref(`${p.id}.tops.reg`, "World") };

  const c0 = d.meta?.counts || {};
  root.innerHTML = `<section class="rep xrep"><p class="asof">As of <b>${esc(R.fmtDay(p.as_of))}</b>${c0.creators_found ? ` · ${esc(c0.creators_found)} creators found, ${esc(c0.audited)} audited` : ""}</p>
    ${segs(tabs.map((t) => ({ v: t.id, label: t.label })), tab, "tab")}<div id="rep-body"></div></section>`;
  const body = $("#rep-body", root);
  const showSeg = () => { const s = $(".seg.on", root); s?.scrollIntoView?.({ inline: "center", block: "nearest" }); };

  const chapterInline = async (t) => {
    const ci = Number.isInteger(t.chapter) ? t.chapter : 0;
    const ch = chaptersList[ci];
    const tiles = [["creators_found", "creators found"], ["audited", "deep audits"], ["rivals", "rivals audited"], ["findings", "market findings"]]
      .filter(([k]) => typeof c0[k] === "number").map(([k, l]) => `<div class="tile"><b class="num">${esc(R.fmtNum(c0[k]))}</b><span>${l}</span></div>`).join("");
    body.innerHTML = `${tiles ? `<div class="tiles">${tiles}</div>` : ""}<article class="prose" lang="en"><div class="prose-body"></div></article>
      ${ch ? `<a class="btn wide" href="#/p/${esc(p.id)}/ch/${ci}">Open in the reader</a>` : ""}`;
    if (!ch) return;
    const html = await store.text(`${p.id}/${ch.file}`);
    if (!ctx.seq() || tab !== t.id) return;
    $(".prose-body", body).appendChild(sanitize(html));
  };
  const chapterList = () => {
    body.innerHTML = `<ul class="chlist">${chaptersList.map((c, i) => `<li><a class="chrow" href="#/p/${esc(p.id)}/ch/${i}">
      <span class="chn num">${esc(String(c.n ?? i).padStart(2, "0"))}</span>
      <span class="cht"><span class="chtitle" dir="auto">${esc(c.title)}</span>${c.headline ? `<span class="chsub" dir="auto">${esc(R.stripTags(c.headline).slice(0, 160))}${R.stripTags(c.headline).length > 160 ? "…" : ""}</span>` : ""}<span class="chmin num">${esc(c.minutes || 1)} min</span></span>${g("chev", "go")}</a></li>`).join("")}</ul>`;
  };
  const topsView = () => {
    const T = d.tops || {};
    const plats = arr(T.platforms).filter((x) => x.count > 0);
    if (!plats.some((x) => x.id === tops.plat)) tops.plat = plats[0]?.id;
    const regions = arr(T.regions).length ? T.regions : ["World", "Arab world", "Egypt"];
    if (!regions.includes(tops.reg)) tops.reg = regions[0];
    const ok = REGION_OK[tops.reg] || (() => true);
    const list = arr(T.items).filter((x) => x.platform === tops.plat && ok(x.region)).slice(0, T.per || 10);
    const pl = plats.find((x) => x.id === tops.plat);
    body.innerHTML = `<div class="filters">${chips(plats.map((x) => ({ v: x.id, html: `${esc(x.label)} <span class="cnt">${esc(x.count)}</span>`, on: x.id === tops.plat })), { name: "plat", cls: "scroll" })}
      ${chips(regions.map((x) => ({ v: x, label: x, on: x === tops.reg })), { name: "reg" })}</div>
      <p class="lead-line">Top ${list.length} on <b>${esc(pl?.label || "")}</b>${tops.reg !== "World" ? ` · ${esc(tops.reg)}` : ""}, by followers</p>
      ${list.length ? `<ol class="tops">${list.map((x, i) => `<li><button type="button" class="trow" data-c="${esc(x.ref?.c || "")}" data-id="${esc(x.ref?.id || "")}">
        <span class="rank num">${i + 1}</span>
        <span class="ct"><span class="ctitle" dir="auto">${esc(x.name)}</span>
          <span class="csub" dir="auto">${esc(x.country || "?")}${x.platform === "other" ? ` · ${esc(x.label)}` : ""}${x.kind === "audited" ? " · deep audit" : ""}</span>
          ${x.niche ? `<span class="cniche" dir="auto">${esc(x.niche)}</span>` : ""}</span>
        <span class="tnum num">${esc(R.fmtFollowers(x.followers))}</span>${badge(x.tag)}</button></li>`).join("")}</ol>`
        : `<p class="empty-note">Nobody on this platform for this pick.</p>`}
      ${T.note ? `<p class="hint">${esc(T.note)}</p>` : ""}`;
  };
  const filtered = (c, list) => {
    const s = stateOf(c);
    let out = list.filter((it) => Object.entries(s.f).every(([k, v]) => v === "" || v == null || str(it[k]) === v));
    if (s.q) {
      const q = s.q.toLowerCase();
      out = out.filter((it) => (it._hay ||= Object.entries(it).filter(([k]) => !/^_/.test(k)).map(([, v]) => (typeof v === "string" ? v : typeof v === "object" && v && !Array.isArray(v) ? Object.values(v).join(" ") : Array.isArray(v) ? v.filter((x) => typeof x === "string").join(" ") : "")).join(" ").toLowerCase()).includes(q));
    }
    const col = c.columns.find((x) => x.key === s.sort.key) || { key: s.sort.key, kind: "text" };
    const val = (it) => { const v = it[col.key]; return col.kind === "tag" ? TAG_RANK[v] || 0 : ["followers", "number", "score"].includes(col.kind) ? (typeof v === "number" && v >= 0 ? v : null) : str(v).toLowerCase() || null; };
    const dir = s.sort.dir === "asc" ? 1 : -1;
    return out.slice().sort((a, b) => {
      const x = val(a), y = val(b);
      if (x == null && y == null) return str(a.name).localeCompare(str(b.name));
      if (x == null) return 1;
      if (y == null) return -1;
      const cmp = typeof x === "number" ? x - y : x.localeCompare(y);
      return cmp * dir || (col.kind !== "followers" ? ((b.biggest_followers ?? -1) - (a.biggest_followers ?? -1)) : 0) || str(a.name).localeCompare(str(b.name));
    });
  };
  const listHtml = (c, list) => {
    const s = stateOf(c), vis = filtered(c, list);
    return `<p class="lead-line"><b class="num">${vis.length}</b> of ${list.length}</p>
      <div class="xtable" role="table" aria-label="${esc(c.title)}">
        <div class="xhead" role="row">${c.columns.map((col, i) => `<button type="button" role="columnheader" class="xc ${i ? `k-${esc(col.kind || "text")}` : "xname"}${col.wide ? " wide" : ""}${s.sort.key === col.key ? " on" : ""}" data-sort="${esc(col.key)}"
          aria-sort="${s.sort.key === col.key ? (s.sort.dir === "asc" ? "ascending" : "descending") : "none"}">${esc(col.label)}${s.sort.key === col.key ? `<span class="arr">${s.sort.dir === "asc" ? "↑" : "↓"}</span>` : ""}</button>`).join("")}</div>
        ${rowsHtml(c, vis.slice(0, s.shown))}
      </div>
      ${vis.length > s.shown ? `<button type="button" class="btn wide" data-x="more">Show ${Math.min(60, vis.length - s.shown)} more</button>` : ""}
      ${vis.length ? "" : `<p class="empty-note">Nothing matches.</p>`}`;
  };
  const collView = async (c) => {
    const list = await items(c);
    if (!ctx.seq() || tab !== c.id) return;
    const s = stateOf(c);
    const groups = arr(c.filters).map((f) => {
      const n = new Map();
      for (const it of list) { const v = str(it[f]); if (v) n.set(v, (n.get(v) || 0) + 1); }
      let vals = [...n].sort((a, b) => (f === "tag" ? (TAG_RANK[b[0]] || 0) - (TAG_RANK[a[0]] || 0) : b[1] - a[1]));
      if (s.f[f] && !n.has(s.f[f])) s.f[f] = "";
      return n.size > 1 ? `<p class="flabel">${esc(label(f))}</p>${chips([{ v: "", label: "All", on: !s.f[f] }, ...vals.slice(0, 24).map(([v, k]) => ({ v, on: s.f[f] === v,
        html: `${f === "tag" ? badge(v) + " " : ""}<span dir="auto">${esc(word(f, v).slice(0, 40))}</span> <span class="cnt">${k}</span>` }))], { name: "f:" + f, cls: "scroll" })}` : "";
    }).filter(Boolean);
    const active = Object.values(s.f).filter(Boolean).length;
    const filt = groups.length <= 1 ? groups.join("") : `${groups[0]}<details class="xmore"${innerWidth >= 760 || s.open ? " open" : ""}><summary>More filters${active ? ` <span class="cnt">${active} on</span>` : ""}</summary><div class="filters">${groups.slice(1).join("")}</div></details>`;
    body.innerHTML = `<h2 class="sec-h">${esc(c.title)}</h2>${c.note ? `<p class="hint lead">${esc(c.note)}</p>` : ""}
      <div class="filters">${c.search ? `<label class="search">${g("search")}<input type="search" data-x="q" placeholder="Search ${esc(c.title.toLowerCase())}" value="${esc(s.q)}" aria-label="Search"></label>` : ""}${filt}</div>
      <div class="xlist">${listHtml(c, list)}</div>`;
  };
  const show = async () => {
    const t = tabs.find((x) => x.id === tab) || tabs[0];
    if (!t) { body.innerHTML = `<p class="empty-note">Nothing in this report yet.</p>`; return; }
    if (t.kind === "chapter") return chapterInline(t);
    if (t.kind === "chapters") return chapterList();
    if (t.kind === "tops") return topsView();
    if (t.kind === "collection") return collView(byId.get(t.id));
    body.innerHTML = `<p class="empty-note">This tab needs a newer app.</p>`;
  };
  await show();
  showSeg();

  async function openCard(cid, id) {
    const c = byId.get(cid);
    if (!c) return;
    const it = (await items(c)).find((x) => x.id === id);
    if (!it) return;
    const first = c.columns[0];
    const facts = c.columns.slice(1).filter((col) => ["followers", "score", "number"].includes(col.kind) && it[col.key] != null)
      .map((col) => `<span class="stat">${col.kind === "score" ? scoreDots(it[col.key]) : `<b class="num">${esc(col.kind === "followers" ? R.fmtFollowers(it[col.key]) : R.fmtNum(it[col.key]))}</b>`} ${esc(col.label.toLowerCase())}</span>`).join("");
    const order = [...arr(c.card), ...Object.keys(it).filter((k) => !arr(c.card).includes(k))].filter((k) => !SKIP.has(k) && !/^_/.test(k) && k in it);
    const filled = order.filter((k) => { const v = it[k]; return !(v == null || v === "" || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length)); });
    const isShort = (v) => typeof v === "number" || typeof v === "boolean" || (typeof v === "string" && v.length <= 70);
    const shortKeys = filled.filter((k) => isShort(it[k])), longKeys = filled.filter((k) => !isShort(it[k]));
    const audit = it.audit_id && ["creators", "builders", "rivals"].map((x) => byId.get(x)).find((x) => x && x.id === ({ creator: "creators", builder: "builders", rival: "rivals" }[it.audit_kind]));
    const title = first.key === "name" ? str(it.name) : str(it[first.key]).slice(0, 140);
    openSheet(`<p class="eyebrow" dir="auto">${esc(c.title)}${subLine(first.sub, it) ? ` · ${esc(subLine(first.sub, it))}` : ""}</p>
      <h2 class="sheet-h" dir="auto">${esc(title)} ${badge(it.tag, { word: true })}</h2>
      ${facts ? `<div class="facts-row">${facts}</div>` : ""}
      ${audit ? `<button type="button" class="btn wide" data-x="open" data-c="${esc(audit.id)}" data-id="${esc(it.audit_id)}">Open the deep audit</button>` : ""}
      ${shortKeys.length ? `<dl class="kv xfacts">${shortKeys.map((k) => `<dt>${esc(topLabel(k))}</dt><dd>${valueHtml(k, it[k])}</dd>`).join("")}</dl>` : ""}
      <div class="xcard">${longKeys.map((k) => `<section class="xf"><h3>${esc(topLabel(k))}</h3>${valueHtml(k, it[k])}</section>`).join("")}</div>`, { label: title.slice(0, 80) });
  }

  root.addEventListener("input", (e) => {
    if (!e.target.matches('[data-x="q"]')) return;
    const c = byId.get(tab);
    if (!c) return;
    const s = stateOf(c);
    s.q = e.target.value.trim();
    s.shown = 60;
    $(".xlist", body).innerHTML = listHtml(c, cache.get(c.id) || []);
  });
  root.addEventListener("click", async (e) => {
    const seg = e.target.closest(".seg");
    if (seg) { tab = seg.dataset.v; ctx.setPref(`${p.id}.tab`, tab); $$(".seg", root).forEach((s) => { s.classList.toggle("on", s === seg); s.setAttribute("aria-selected", s === seg); }); showSeg(); await show(); return; }
    const chip = e.target.closest(".chip");
    if (chip) {
      const grp = chip.closest("[data-group]")?.dataset.group || "", v = chip.dataset.v;
      if (grp.startsWith("f:")) stateOf(byId.get(tab)).open = !!chip.closest(".xmore");
      if (grp === "plat") { tops.plat = v; ctx.setPref(`${p.id}.tops.plat`, v); topsView(); }
      else if (grp === "reg") { tops.reg = v; ctx.setPref(`${p.id}.tops.reg`, v); topsView(); }
      else if (grp.startsWith("f:")) {
        const c = byId.get(tab), s = stateOf(c);
        s.f = { ...s.f, [grp.slice(2)]: v }; s.shown = 60;
        const x = scrollX, y = scrollY;
        await collView(c);
        scrollTo(x, y);
      }
      return;
    }
    const head = e.target.closest("[data-sort]");
    if (head) {
      const c = byId.get(tab), s = stateOf(c), col = c.columns.find((x) => x.key === head.dataset.sort);
      const dflt = ["followers", "number", "score", "tag"].includes(col?.kind) ? "desc" : "asc";
      s.sort = s.sort.key === head.dataset.sort ? { key: s.sort.key, dir: s.sort.dir === "asc" ? "desc" : "asc" } : { key: head.dataset.sort, dir: dflt };
      ctx.setPref(`${p.id}.${c.id}.sort`, s.sort);
      $(".xlist", body).innerHTML = listHtml(c, cache.get(c.id) || []);
      return;
    }
    if (e.target.closest('[data-x="more"]')) { const c = byId.get(tab), s = stateOf(c); s.shown += 60; $(".xlist", body).innerHTML = listHtml(c, cache.get(c.id) || []); return; }
    const row = e.target.closest(".xrow, .trow");
    if (row && row.dataset.c) { await openCard(row.dataset.c, row.dataset.id); return; }
  });
  // the deep-audit button lives in the sheet, outside root
  const onSheet = async (e) => {
    if (!root.isConnected) { document.removeEventListener("click", onSheet); return; }
    const b = e.target.closest('#sheet [data-x="open"]');
    if (b) await openCard(b.dataset.c, b.dataset.id);
  };
  document.addEventListener("click", onSheet);
}
