// The front of the app: one private page from the data repo (eyes/index.html).
// It runs in a frame that can reach nothing here: the sandbox has no allow-same-origin, so the key, the storage and
// the app stay out of its reach, and its scripts run only because the CSP in index.html names their hashes
// (dev/eyes-hashes.mjs writes them; an unknown script stays dead). The page is told the safe areas of the phone and
// where "Ask" is answered. It can send back the word "reports", and what he marks: the door (door.js) keeps that here.
import * as R from "../rules.js";
import * as store from "../store.js";
import { esc } from "../ui.js";
import { mkrDoor } from "./door.js";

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

/** The stored page as { html, sha }; null when this shell's CSP does not name all its scripts and styles (another version's page). */
export async function page() {
  const { body: html, sha256: sha } = await store.file(PAGE);
  const csp = document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || "";
  return (await R.cspNames(csp, html)) ? { html, sha } : null;
}

export function render(root, html, { go }) {
  leave = () => go("/reports");
  const told = esc(JSON.stringify({ ...insets(), ask: R.ASK_URL }));
  frame = document.createElement("iframe");
  frame.title = "MK Research";
  frame.setAttribute("sandbox", "allow-scripts allow-popups allow-popups-to-escape-sandbox");
  // One door for every frame, before the page is in it. No third word: the key is read-only, so nobody carries his marks to
  // the night, and the page must not promise it.
  try { mkrDoor(frame, localStorage); } catch { /* a browser without storage: the page works, his marks last one visit */ }
  frame.srcdoc = html.replace(/<html\b([^>]*)>/i, (_, a) => `<html${a} data-app="${told}">`);
  frame.addEventListener("load", () => frame.contentWindow?.focus()); // the arrow keys work at once
  root.replaceChildren(frame);
}
