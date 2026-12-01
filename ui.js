// Small DOM helpers shared by every view: escaping, glyphs, trust badges, chips, the toast and the sheet.
import * as R from "./rules.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const PATHS = {
  home: "M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z",
  timeseries: "M4 18 9 12l4 3 7-9M4 21h16",
  report: "M6 3.5h9l3 3V20.5H6zM9 9h6M9 12.5h6M9 16h4",
  playbook: "M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z",
  generic: "M5 5h14v14H5zM5 10h14M10 10v9",
  gear: "M12 8.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8zM19.4 13.5l1.6 1.2-1.8 3.1-1.9-.7a7 7 0 0 1-1.7 1l-.3 2h-3.6l-.3-2a7 7 0 0 1-1.7-1l-1.9.7-1.8-3.1 1.6-1.2a7 7 0 0 1 0-3l-1.6-1.2 1.8-3.1 1.9.7a7 7 0 0 1 1.7-1l.3-2h3.6l.3 2a7 7 0 0 1 1.7 1l1.9-.7 1.8 3.1-1.6 1.2a7 7 0 0 1 0 3z",
  back: "M15 5l-7 7 7 7",
  chev: "M9 5l7 7-7 7",
  close: "M6 6l12 12M18 6 6 18",
  key: "M14.5 4a5.5 5.5 0 0 0-5.2 7.3L3.5 17v3.5H7V18h2.5v-2.5H12l1.2-1.2A5.5 5.5 0 1 0 14.5 4zM16 7.5a1 1 0 1 1 0 2 1 1 0 0 1 0-2z",
  paste: "M9 4h6v3H9zM7 5.5H5.5v15h13v-15H17M9 12h6M9 15.5h6",
  sync: "M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3M18 3v4h-4M6 21v-4h4",
  print: "M7 9V4h10v5M7 17H4.5v-7h15v7H17M7 14h10v6.5H7z",
  share: "M12 15V4M8 8l4-4 4 4M5 12v8h14v-8",
  report2: "M5 4h14v16H5zM8 8h8M8 12h8M8 16h5",
  external: "M14 4h6v6M20 4l-9 9M18 14v5H5V6h5",
  offline: "M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 4.5-2.6M19 13a10 10 0 0 0-3-2M2 9.5a15 15 0 0 1 4.5-2.8M22 9.5A15 15 0 0 0 11 5.3M12 20h.01",
  up: "M12 5l7 12H5z",
  down: "M12 19 5 7h14z",
  alert: "M12 4 2.5 20h19zM12 10v4.5M12 17.5h.01",
  search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20",
  mixed: "M12 4.5 19.5 12 12 19.5 4.5 12z",
  dot: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  star: "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z",
};
export function g(name, cls = "") {
  const fill = ["up", "down", "star", "mixed", "dot"].includes(name) ? ' class="gf"' : "";
  return `<svg class="gl ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path${fill} d="${PATHS[name] || PATHS.generic}"/></svg>`;
}
export const viewGlyph = (view) => (["timeseries", "report", "playbook"].includes(view) ? view : "generic");

// Trust badge: a shape and a letter, the word in its label.
export function badge(tag, { word = false } = {}) {
  const t = R.TAGS.includes(tag) ? tag : "Unverified";
  const l = R.tagLetter(t);
  return `<span class="tb tb-${l.toLowerCase()}${word ? " wide" : ""}" title="${t}" aria-label="${t}"><i>${l}</i>${word ? `<b>${t}</b>` : ""}</span>`;
}
export const trustLegend = () => `<div class="legend" aria-label="Trust">${badge("Confirmed", { word: true })}${badge("Likely", { word: true })}${badge("Unverified", { word: true })}</div>`;

export function chips(items, { name, multi = false, cls = "" } = {}) {
  return `<div class="chips ${cls}" role="group"${name ? ` data-group="${esc(name)}"` : ""}>${items.map((it) =>
    `<button type="button" class="chip${it.on ? " on" : ""}" data-v="${esc(it.v)}" aria-pressed="${it.on ? "true" : "false"}"${multi ? ' data-multi="1"' : ""}>${it.html ?? esc(it.label)}</button>`).join("")}</div>`;
}
export function segs(items, active, name) {
  return `<div class="segs" role="tablist" data-group="${esc(name)}">${items.map((it) =>
    `<button type="button" role="tab" class="seg${it.v === active ? " on" : ""}" data-v="${esc(it.v)}" aria-selected="${it.v === active}">${esc(it.label)}</button>`).join("")}</div>`;
}

// ---------- toast ----------
let toastTimer = 0;
export function toast(msg, { ms = 3600 } = {}) {
  let t = document.getElementById("toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "toast";
    t.setAttribute("role", "status");
    t.setAttribute("aria-live", "polite");
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), ms);
}

// ---------- sheet (bottom on a phone, side panel on a computer) ----------
let lastFocus = null;
export function openSheet(html, { label = "Details" } = {}) {
  closeSheet(true);
  lastFocus = document.activeElement;
  const wrap = document.createElement("div");
  wrap.id = "sheet";
  wrap.innerHTML = `<div class="scrim" data-act="close-sheet"></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(label)}" tabindex="-1">
      <div class="grab" aria-hidden="true"></div>
      <button type="button" class="iconbtn sheet-x" data-act="close-sheet" aria-label="Close">${g("close")}</button>
      <div class="sheet-body">${html}</div>
    </section>`;
  document.body.appendChild(wrap);
  document.body.classList.add("sheet-open");
  requestAnimationFrame(() => { wrap.classList.add("on"); wrap.querySelector(".sheet").focus({ preventScroll: true }); });
  return wrap.querySelector(".sheet-body");
}
export function closeSheet(instant = false) {
  const w = document.getElementById("sheet");
  if (!w) return;
  document.body.classList.remove("sheet-open");
  if (instant) w.remove();
  else { w.classList.remove("on"); setTimeout(() => w.remove(), 220); }
  lastFocus?.focus?.({ preventScroll: true });
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });
document.addEventListener("click", (e) => { if (e.target.closest?.('[data-act="close-sheet"]')) closeSheet(); });

// ---------- generic rendering for fields the app doesn't know yet ----------
const human = (k) => String(k).replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
const isUrl = (s) => typeof s === "string" && /^https?:\/\/[^\s"<>]+$/.test(s);
export function linkOut(url, label) {
  return isUrl(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label || url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 40))}${g("external", "sm")}</a>` : esc(label || url || "");
}
export function scalar(v) {
  if (v == null || v === "") return '<span class="faint">–</span>';
  if (typeof v === "number") return `<span class="num">${esc(R.fmtNum(v))}</span>`;
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (isUrl(v)) return linkOut(v);
  return esc(v);
}
export function generic(v, depth = 0) {
  if (v == null || typeof v !== "object") return scalar(v);
  if (Array.isArray(v)) {
    if (!v.length) return '<span class="faint">none</span>';
    if (v.every((x) => x == null || typeof x !== "object")) return `<ul class="glist">${v.slice(0, 60).map((x) => `<li>${scalar(x)}</li>`).join("")}</ul>`;
    const rows = v.filter((x) => x && typeof x === "object" && !Array.isArray(x)).slice(0, 80);
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))].slice(0, 8);
    return `<div class="tw"><table class="gtable"><thead><tr>${cols.map((c) => `<th>${esc(human(c))}</th>`).join("")}</tr></thead><tbody>${rows.map((r) =>
      `<tr>${cols.map((c) => `<td>${depth > 1 ? scalar(typeof r[c] === "object" ? JSON.stringify(r[c]) : r[c]) : (r[c] && typeof r[c] === "object" ? generic(r[c], depth + 1) : scalar(r[c]))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
  return `<dl class="kv">${Object.entries(v).slice(0, 60).map(([k, x]) => `<dt>${esc(human(k))}</dt><dd>${depth > 2 ? scalar(JSON.stringify(x)) : generic(x, depth + 1)}</dd>`).join("")}</dl>`;
}
export const humanKey = human;

// Long research text: the first sentence shows, the rest opens on a tap.
export function brief(text, { tagged = true } = {}) {
  const raw = String(text || "").trim();
  if (!raw) return "";
  const tag = tagged ? R.trailingTag(raw) : null;
  const clean = R.stripTags(raw);
  let head = clean, rest = "";
  if (clean.length > 190) {
    const m = clean.match(/^(.{30,200}?[.!?])\s+(.+)$/s);
    if (m) { head = m[1]; rest = m[2]; }
    else { head = clean.slice(0, 170).replace(/[\s,;:]+\S*$/, "") + "…"; rest = clean; }
  }
  return `<div class="brief"><p>${esc(head)}${tag ? " " + badge(tag) : ""}</p>${rest ? `<details><summary>More</summary><p>${esc(rest)}</p></details>` : ""}</div>`;
}
