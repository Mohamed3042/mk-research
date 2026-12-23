// The front of the app: one private page from the data repo (eyes/index.html).
// It runs in a frame that can reach nothing here: the sandbox has no allow-same-origin, so the key, the storage and
// the app stay out of its reach, and its scripts run only because the CSP in index.html names their hashes
// (dev/eyes-hashes.mjs writes them; an unknown script stays dead). The page is told the safe areas of the phone and
// where "Ask" is answered, and it can send one word back: "reports".
import * as R from "../rules.js";
import * as store from "../store.js";
import { esc } from "../ui.js";

const PAGE = "eyes/index.html";
let frame = null;
let leave = () => {};

function insets() {
  const d = document.createElement("div");
  d.className = "inset-probe";
  document.body.appendChild(d);
  const c = getComputedStyle(d);
  const px = (v) => Math.round(parseFloat(v)) || 0;
  const out = { sat: px(c.paddingTop), sar: px(c.paddingRight), sab: px(c.paddingBottom), sal: px(c.paddingLeft) };
  d.remove();
  return out;
}

addEventListener("message", (e) => {
  if (frame?.isConnected && e.source === frame.contentWindow && e.data?.mkr === "reports") leave();
});
addEventListener("resize", () => {
  if (frame?.isConnected) frame.contentWindow.postMessage({ mkrInsets: insets() }, "*");
});

/** The stored page; null when this shell's CSP does not name all its scripts and styles (another version's page). */
export async function page() {
  const html = await store.text(PAGE);
  const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || "";
  return (await R.cspNames(csp, html)) ? html : null;
}

export function render(root, html, { go }) {
  leave = () => go("/reports");
  const told = esc(JSON.stringify({ ...insets(), ask: R.ASK_URL }));
  frame = document.createElement("iframe");
  frame.title = "MK Research";
  frame.setAttribute("sandbox", "allow-scripts allow-popups allow-popups-to-escape-sandbox");
  frame.srcdoc = html.replace(/<html\b([^>]*)>/i, (_, a) => `<html${a} data-app="${told}">`);
  frame.addEventListener("load", () => frame.contentWindow?.focus()); // the arrow keys work at once
  root.replaceChildren(frame);
}
