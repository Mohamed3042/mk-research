// The period report: one page for the chosen range, made for A4. Print, or share it as one self-contained HTML file.
import * as R from "../rules.js";
import * as store from "../store.js";
import * as C from "../charts.js";
import { esc, g, badge, trustLegend, toast, humanKey, $ } from "../ui.js";
import { getRange, filteredEvents, withPts, periodCard, PLACES } from "./timeseries.js";

const HIRING = { up: "Up", down: "Down", mixed: "Mixed", unknown: "Unclear" };

function reportHtml(p, D, range, confirmedOnly, chartW) {
  const m = store.manifest();
  const evs = filteredEvents(D, range, {}, confirmedOnly);
  const cards = D.series.map((s) => periodCard(withPts(D, s, range, confirmedOnly), R.periodStats(s, range, confirmedOnly), { compact: true })).join("");
  const figs = D.series.map((s) => {
    const ss = withPts(D, s, range, confirmedOnly);
    return `<figure class="rp-fig s${ss.hue}"><figcaption><b>${esc(s.label)}</b> <span>${esc(s.unit)}</span></figcaption>${C.line(null, ss, { range, events: evs, w: chartW, height: 180 })}</figure>`;
  }).join("");
  const rows = evs.map((e) => `<tr><td class="num">${esc(R.fmtDay(e.date))}</td><td>${esc(PLACES[e.country] || e.country)}</td><td>${esc(e.title)}<br><span class="faint">${esc(humanKey(e.category))}</span></td><td>${esc(HIRING[e.hiring] || e.hiring)}</td><td>${badge(e.tag)}</td></tr>`).join("");
  const made = new Date().toISOString();
  return `<header class="rp-head">
      <p class="eyebrow">MK Research · Period report</p>
      <h1>${esc(p.title)}</h1>
      <p class="rp-range num">${esc(R.fmtYears(range))}</p>
      <p class="rp-meta">Data as of ${esc(R.fmtDay(p.as_of))} · published ${esc(R.publishedWords(m?.published_at))} · made ${esc(R.fmtDay(made))}${confirmedOnly ? " · Confirmed values only" : ""}</p>
    </header>
    <section class="rp-sec"><h2>The period at a glance</h2><p class="sub">First and last value inside the range, the change, and the high and low.</p><div class="rp-cards">${cards}</div></section>
    <section class="rp-sec"><h2>Charts</h2><p class="sub">Marks under each chart are events: ▲ hiring up, ▼ hiring down, ◆ mixed, ● unclear.</p><div class="rp-figs">${figs}</div></section>
    <section class="rp-sec"><h2>Events in the period</h2>${evs.length ? `<div class="tw"><table class="rp-table"><thead><tr><th>Date</th><th>Where</th><th>Event</th><th>Hiring</th><th>Trust</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="faint">No events in this range.</p>`}</section>
    <section class="rp-sec rp-trust"><h2>How sure</h2>${trustLegend()}<p class="sub">Confirmed: read in the source. Likely: from a good source with a small gap. Unverified: a guess or not checked yet. Each value keeps the tag it had in the research.</p></section>`;
}

export async function render(root, p, D, ctx) {
  const range = getRange(p, D, ctx.pref);
  const confirmedOnly = !!ctx.pref(`${p.id}.confirmed`, false);
  root.innerHTML = `<div class="report-actions no-print">
      <button type="button" class="btn primary" data-act="print">${g("print")}Print</button>
      <button type="button" class="btn" data-act="share-html">${g("share")}Share HTML</button>
    </div>
    <article class="report-page" id="report-page"></article>`;
  const page = $("#report-page", root);
  page.innerHTML = reportHtml(p, D, range, confirmedOnly, 700);
  root.addEventListener("click", async (e) => {
    if (e.target.closest('[data-act="print"]')) { window.print(); return; }
    if (e.target.closest('[data-act="share-html"]')) {
      let css = "";
      try { css = await (await fetch("app.css")).text(); } catch { /* the file still reads without the styles */ }
      css = css.replace(/@font-face\s*{[^}]*}/g, "");
      const name = `mk-research-${p.id}-${range.from}-${range.to}.html`;
      const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(p.title)} · ${esc(R.fmtYears(range))}</title><style>${css}</style></head><body class="standalone"><main class="report-standalone"><article class="report-page">${page.innerHTML}</article></main></body></html>`;
      const file = new File([html], name, { type: "text/html" });
      try {
        if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: p.title }); return; }
      } catch (err) { if (err?.name === "AbortError") return; }
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast("Saved the report as one HTML file.");
    }
  });
}
