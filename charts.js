// SVG charts drawn at the container's real width. Style follows MK Launcher's charts: 2px lines, a 10% area wash,
// hairline grid, text in ink tokens (never the series colour), tabular numbers, direct labels instead of legends.
import * as R from "./rules.js";
import { esc } from "./ui.js";

const ms = (d) => { const s = String(d); return Date.UTC(+s.slice(0, 4), (+s.slice(5, 7) || 1) - 1, +s.slice(8, 10) || 1); };
const width = (el, min = 280) => Math.max(min, Math.round(el?.getBoundingClientRect?.().width || el?.clientWidth || 340));

function niceTicks(lo, hi, n = 4) {
  if (lo === hi) { const d = Math.abs(lo) * 0.1 || 1; lo -= d; hi += d; }
  const span = hi - lo;
  const step0 = span / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n + 0.5) || mag * 10;
  const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step;
  const out = [];
  for (let v = a; v <= b + step / 2; v += step) out.push(+v.toFixed(10));
  return out;
}

const DIR = { up: "up", down: "down", mixed: "mixed" };
function markerPath(kind, x, y, r = 5) {
  if (kind === "up") return `M${x} ${y - r}L${x + r} ${y + r * 0.8}H${x - r}Z`;
  if (kind === "down") return `M${x} ${y + r}L${x + r} ${y - r * 0.8}H${x - r}Z`;
  if (kind === "mixed") return `M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z`;
  return `M${x - 3.2} ${y}a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0 -6.4 0`;
}

// A line chart for one series in a year range, with the events of that range on its time axis.
// s: { label, unit, freq, hue, pts:[{d,v,tag}] }. Returns the SVG markup; bind() adds the tap readout and markers.
export function line(el, s, { range, events = [], height = 196, w } = {}) {
  const W = w || width(el);
  const H = height;
  const hasEv = events.length > 0;
  const padL = 42, padR = 58, padT = 14, padB = hasEv ? 46 : 26;
  const pw = W - padL - padR, ph = H - padT - padB;
  const t0 = Date.UTC(range.from, 0, 1), t1 = Date.UTC(range.to + 1, 0, 1) - 1;
  const X = (d) => padL + ((ms(d) - t0) / (t1 - t0)) * pw;
  const pts = s.pts;
  const head = `<svg class="chart s${s.hue}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(s.label)}, ${esc(R.fmtYears(range))}">`;
  if (!pts.length) {
    return `${head}<text class="empty" x="${W / 2}" y="${H / 2}" text-anchor="middle">No values in ${esc(R.fmtYears(range))}</text></svg>`;
  }
  let lo = Infinity, hi = -Infinity;
  for (const p of pts) { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v); }
  const ticks = niceTicks(lo, hi, ph < 120 ? 3 : 4);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const Y = (v) => padT + ph - ((v - y0) / (y1 - y0 || 1)) * ph;
  const grid = ticks.map((t) => `<line x1="${padL}" x2="${W - padR + 6}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}"/>`).join("");
  const ylab = ticks.map((t) => `<text x="${padL - 7}" y="${(Y(t) + 4).toFixed(1)}" text-anchor="end">${esc(R.fmtNum(t))}</text>`).join("");
  const years = range.to - range.from + 1;
  const step = Math.max(1, Math.ceil(years / Math.max(2, Math.floor(pw / 46))));
  let xlab = "";
  for (let y = range.from; y <= range.to; y += step) {
    const x = X(`${y}-01-01`);
    xlab += `<line class="tick" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${padT + ph}" y2="${padT + ph + 4}"/><text x="${(x + (years <= 3 ? 0 : 0)).toFixed(1)}" y="${padT + ph + 17}" text-anchor="${y === range.from ? "start" : "middle"}">${years > 12 ? `’${String(y).slice(2)}` : y}</text>`;
  }
  // One point alone (an annual series in a one-year range) still shows as a dot.
  const xy = pts.map((p) => [X(p.d), Y(p.v)]);
  const dline = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  const area = pts.length > 1 ? `<path class="ar" d="${dline}L${xy[xy.length - 1][0].toFixed(1)} ${padT + ph}L${xy[0][0].toFixed(1)} ${padT + ph}Z"/>` : "";
  const dots = pts.length <= 40 ? xy.map(([x, y], i) => `<circle class="pt${pts[i].tag !== "Confirmed" ? " soft" : ""}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${pts.length <= 12 ? 3 : 2}"/>`).join("") : "";
  const last = xy[xy.length - 1];
  const endLabel = `<circle class="end" cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.5"/><text class="endv" x="${(last[0] + 7).toFixed(1)}" y="${(last[1] + 4).toFixed(1)}">${esc(R.fmtVal(pts[pts.length - 1].v, s.unit))}</text>`;
  // events: grouped into 16px buckets on the time axis
  let ev = "";
  if (hasEv) {
    const yy = H - 12;
    const buckets = new Map();
    for (const e of events) {
      const x = X(e.date);
      if (x < padL - 1 || x > padL + pw + 1) continue;
      const k = Math.round((x - padL) / 16);
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(e);
    }
    ev = `<line class="evaxis" x1="${padL}" x2="${padL + pw}" y1="${yy}" y2="${yy}"/>`;
    for (const [k, list] of buckets) {
      const x = Math.min(padL + pw, padL + k * 16);
      const dirs = new Set(list.map((e) => DIR[e.hiring] || "unknown"));
      const kind = dirs.size === 1 ? [...dirs][0] : "mixed";
      ev += `<g class="ev ev-${kind}" data-ev="${esc(list.map((e) => e.id).join(" "))}" tabindex="0" role="button" aria-label="${list.length} event${list.length > 1 ? "s" : ""}, ${esc(R.fmtDay(list[0].date))}">
        <rect class="hit" x="${(x - 12).toFixed(1)}" y="${yy - 13}" width="24" height="26"/>
        <path d="${markerPath(kind, x, yy)}"/></g>`;
    }
  }
  return `${head}<g class="grid">${grid}</g><g class="axis">${ylab}${xlab}</g>
    ${area}<path class="ln" d="${dline}"/>${dots}${endLabel}
    <g class="readout" aria-hidden="true"><line class="cross" y1="${padT}" y2="${padT + ph}"/><circle class="rdot" r="4.5"/><rect class="rbg" rx="7" height="22"/><text class="rtx"></text></g>
    <rect class="plot" x="${padL}" y="${padT}" width="${pw}" height="${ph}" data-plot="1"/>
    ${ev}</svg>`;
}

// Tap or drag over a line chart: a crosshair and the nearest value with its date and trust word.
export function bindLine(svgHost, s, { onEvents } = {}) {
  const svg = svgHost.querySelector("svg.chart");
  if (!svg || !s.pts.length) return;
  const vb = svg.viewBox.baseVal;
  const plot = svg.querySelector("[data-plot]");
  const ro = svg.querySelector(".readout");
  const px = +plot.getAttribute("x"), pw = +plot.getAttribute("width"), pt = +plot.getAttribute("y"), ph = +plot.getAttribute("height");
  const circles = s.pts.map((p) => p.d);
  const pathPts = [];
  const d = svg.querySelector("path.ln").getAttribute("d").match(/[ML]([\d.]+) ([\d.]+)/g) || [];
  for (const seg of d) { const [x, y] = seg.slice(1).split(" ").map(Number); pathPts.push([x, y]); }
  const show = (clientX) => {
    const r = svg.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * vb.width;
    if (x < px - 8 || x > px + pw + 8) return;
    let best = 0, bd = Infinity;
    pathPts.forEach(([xx], i) => { const dd = Math.abs(xx - x); if (dd < bd) { bd = dd; best = i; } });
    const [cx, cy] = pathPts[best];
    const p = s.pts[best];
    ro.classList.add("on");
    ro.querySelector(".cross").setAttribute("x1", cx); ro.querySelector(".cross").setAttribute("x2", cx);
    ro.querySelector(".rdot").setAttribute("cx", cx); ro.querySelector(".rdot").setAttribute("cy", cy);
    const tx = ro.querySelector(".rtx");
    tx.textContent = `${R.fmtDate(p.d, s.freq)}  ${R.fmtVal(p.v, s.unit)}${p.tag !== "Confirmed" ? `  · ${p.tag}` : ""}`;
    const tw = tx.getComputedTextLength ? tx.getComputedTextLength() : 120;
    const bx = Math.min(Math.max(cx - tw / 2 - 8, 2), vb.width - tw - 18);
    tx.setAttribute("x", bx + 8); tx.setAttribute("y", pt + 2);
    const bg = ro.querySelector(".rbg");
    bg.setAttribute("x", bx); bg.setAttribute("y", pt - 13); bg.setAttribute("width", tw + 16);
    void circles; void ph;
  };
  plot.addEventListener("pointerdown", (e) => show(e.clientX));
  plot.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse" || e.buttons) show(e.clientX); });
  plot.addEventListener("pointerleave", () => ro.classList.remove("on"));
  svg.querySelectorAll(".ev").forEach((g) => {
    const open = () => onEvents?.(g.dataset.ev.split(" "));
    g.addEventListener("click", open);
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
  });
}

export function spark(pts, hue, w = 92, h = 30) {
  if (pts.length < 2) return `<svg class="spark s${hue}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"></svg>`;
  let lo = Infinity, hi = -Infinity, a = Infinity, b = -Infinity;
  for (const p of pts) { lo = Math.min(lo, p.v); hi = Math.max(hi, p.v); const t = ms(p.d); a = Math.min(a, t); b = Math.max(b, t); }
  const X = (d) => 2 + ((ms(d) - a) / (b - a || 1)) * (w - 4);
  const Y = (v) => h - 3 - ((v - lo) / (hi - lo || 1)) * (h - 6);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${X(p.d).toFixed(1)} ${Y(p.v).toFixed(1)}`).join("");
  return `<svg class="spark s${hue}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path class="ln" d="${d}"/></svg>`;
}

// Family x year coverage: share of expected periods present, five amber steps.
export function heatmap(el, cov, range) {
  const W = width(el, 300);
  const yi = cov.years.map((y, i) => [y, i]).filter(([y]) => y >= range.from && y <= range.to);
  const labW = W < 560 ? 112 : 210;
  const cw = (W - labW - 4) / Math.max(1, yi.length);
  const ch = 26, top = 22;
  const H = top + cov.families.length * (ch + 3) + 4;
  const step = Math.max(1, Math.ceil(yi.length / Math.floor((W - labW) / 34)));
  let out = `<svg class="chart heat" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Coverage by family and year">`;
  yi.forEach(([y], j) => { if (j % step === 0) out += `<text class="ax" x="${(labW + j * cw + cw / 2).toFixed(1)}" y="14" text-anchor="middle">${esc(yi.length > 10 ? `’${String(y).slice(2)}` : y)}</text>`; });
  cov.families.forEach((f, i) => {
    const y = top + i * (ch + 3);
    const name = W < 560 ? R.shortFamily(f) : f;
    out += `<text class="lb" x="0" y="${y + 17}">${esc(name.length > 18 && W < 560 ? name.slice(0, 17) + "…" : name)}</text>`;
    yi.forEach(([yr, k], j) => {
      const v = cov.share[i][k];
      const n = cov.n_series?.[i]?.[k] ?? 0;
      const lvl = v == null || !n ? 0 : v >= 0.8 ? 5 : v >= 0.6 ? 4 : v >= 0.4 ? 3 : v >= 0.2 ? 2 : 1;
      out += `<rect class="hc h${lvl}" x="${(labW + j * cw + 1).toFixed(1)}" y="${y}" width="${Math.max(1, cw - 2).toFixed(1)}" height="${ch}" rx="${Math.min(5, cw / 3).toFixed(1)}" data-cell="${esc(f)}|${esc(yr)}|${esc(n)}|${v == null ? "" : esc(Math.round(v * 100))}"/>`;
    });
  });
  return out + "</svg>";
}

// Pay bands: one row per band, low to high, on one shared axis. rows: [{label, sub, lo, hi, tag}]
export function bands(el, rows, { unit = "" } = {}) {
  const W = width(el, 300);
  const rowH = 50, top = 6;
  const max = Math.max(...rows.map((r) => r.hi ?? r.lo ?? 0), 1);
  const ticks = niceTicks(0, max, W < 500 ? 3 : 5).filter((t) => t <= max * 1.15);
  const scaleMax = Math.max(ticks[ticks.length - 1] || max, max);
  const L = 6, Rr = W - 8;
  const X = (v) => L + (v / scaleMax) * (Rr - L);
  const H = top + rows.length * rowH + 22;
  const chars = Math.max(20, Math.floor((W - 12) / 7.4));
  let out = `<svg class="chart bands" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Pay bands${unit ? ", " + esc(unit) : ""}"><g class="grid">`;
  for (const t of ticks) out += `<line x1="${X(t).toFixed(1)}" x2="${X(t).toFixed(1)}" y1="${top}" y2="${H - 20}"/>`;
  out += `</g><g class="axis">${ticks.map((t, i) => `<text x="${X(t).toFixed(1)}" y="${H - 5}" text-anchor="${i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle"}">${esc(R.fmtNum(t))}</text>`).join("")}</g>`;
  rows.forEach((r, i) => {
    const y = top + i * rowH;
    const lo = r.lo ?? r.hi, hi = r.hi ?? r.lo;
    const x1 = X(lo), x2 = Math.max(X(hi), x1 + 8);
    const val = Math.round(lo) === Math.round(hi) ? R.fmtNum(lo) : `${R.fmtNum(lo)}–${R.fmtNum(hi)}`;
    const vw = val.length * 7.6 + 8;
    const right = x2 + vw < Rr;
    out += `<g class="band t-${R.tagLetter(r.tag).toLowerCase()}" data-i="${i}"><rect class="hit" x="0" y="${y}" width="${W}" height="${rowH}"/>
      <text class="lb" x="${L}" y="${y + 15}">${esc(r.label.length > chars ? r.label.slice(0, chars - 1) + "…" : r.label)}</text>
      <rect class="bar" x="${x1.toFixed(1)}" y="${y + 25}" width="${(x2 - x1).toFixed(1)}" height="10" rx="5"/>
      <text class="vl" x="${(right ? x2 + 7 : x1 - 7).toFixed(1)}" y="${y + 34}" text-anchor="${right ? "start" : "end"}">${esc(val)}</text></g>`;
  });
  return out + "</svg>";
}
