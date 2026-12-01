// Any product whose view type this app doesn't know yet: every file, shown as plain tables. Nothing breaks.
import * as R from "../rules.js";
import * as store from "../store.js";
import { esc, generic } from "../ui.js";

export const title = (p) => p.short;

export async function render(root, p, r, ctx) {
  const parts = await Promise.all(p.files.map(async (f) => {
    let inner = "";
    if (f.path.endsWith(".json")) { try { inner = generic(await store.json(f.path)); } catch { inner = '<p class="faint">Not readable.</p>'; } }
    else inner = `<p class="faint">${esc(R.fmtNum(f.bytes / 1000))} kB</p>`;
    return `<details class="more"${p.files.length === 1 ? " open" : ""}><summary>${esc(f.path.slice(p.id.length + 1))}</summary>${inner}</details>`;
  }));
  if (!ctx.seq()) return;
  root.innerHTML = `<section class="gen"><p class="asof">As of <b>${esc(R.fmtDay(p.as_of))}</b>${p.headline ? ` · ${esc(p.headline)}` : ""}</p>
    <p class="lead-line">This research uses a view this app doesn't have yet, so it shows as tables.</p>${parts.join("")}</section>`;
}
