// Dev only. An invented front page and an invented research, so that the app is tested without one line of the real one.
// The page does what the real one does at the edge of its frame: it says "read" once, gives every mark to the app, leads
// to the reports, and carries its own letters inside the file.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { cspOf, hashesOf, withHashes } from "./eyes-hashes.mjs";

const at = (p) => new URL(p, import.meta.url);
const LETTERS = readFileSync(at("../fonts/dm-sans-latin-600-normal.woff2")).toString("base64");
export const FRONT = "eyes/index.html", REPORT = "tides/data.json", OTHER = "lamps/data.json";
export const GUESS = "mine/m-guess-lamps";

/** day changes the data only; code changes a script, so it is the page of another version of the app. */
export const frontPage = ({ day = "The first day", code = "" } = {}) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Invented morning</title>
<style>
@font-face { font-family: Own; src: url(data:font/woff2;base64,${LETTERS}) format("woff2"); }
html, body { margin: 0; min-height: 100%; background: #101418; color: #e8e2d4; font: 20px/1.5 Own, serif; }
body { display: grid; gap: 14px; align-content: center; justify-items: start; min-height: 100vh; box-sizing: border-box; padding: 60px 24px; }
h1 { margin: 0; font-size: 34px; } button, input, a { font: inherit; min-height: 44px; color: inherit; background: none; border: 1px solid #56606a; border-radius: 10px; padding: 6px 14px; }
</style>
</head>
<body>
<script type="application/json" id="night">${JSON.stringify({ day }).replace(/</g, "\\u003c")}</script>
<h1 id="day"></h1>
<p id="guessed"></p>
<button id="guess" type="button">I guess 12 lamps</button>
<button id="arabic" type="button">Arabic</button>
<input id="typed" aria-label="A question">
<a id="ask" target="_blank" rel="noopener">Ask</a>
<button id="reportsBtn" type="button">Reports</button>
<script>
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id), told = JSON.parse(document.documentElement.dataset.app || "{}");
  const kept = {}, waits = new Map(), count = { answers: 0, done: 0, night: null, insets: 0 };
  let n = 0;
  const show = () => {
    const mine = kept["${GUESS}"];
    document.documentElement.lang = kept["page/memo"]?.lang || "en";
    $("day").textContent = JSON.parse($("night").textContent).day;
    $("guess").hidden = !!mine;
    $("guessed").textContent = mine ? "You said " + mine.value + "." : "";
    $("ask").href = told.ask || "#";
  };
  const keep = (path, doc) => new Promise((ok) => {
    const me = ++n;
    waits.set(me, (yes) => { if (yes) kept[path] = doc; show(); ok(yes); });
    parent.postMessage({ mkr: "keep", n: me, path, doc }, "*");
  });
  addEventListener("message", (e) => {
    if (e.source !== parent) return;
    const m = e.data;
    if (m.mkrInsets) count.insets++;
    if (m.mkrKept) { count.answers++; count.night = m.mkrKept.night; Object.assign(kept, m.mkrKept.docs); show(); }
    if (m.mkrDone) { count.done++; waits.get(m.mkrDone.n)?.(m.mkrDone.ok); }
  });
  $("reportsBtn").onclick = () => parent.postMessage({ mkr: "reports" }, "*");
  $("arabic").onclick = () => keep("page/memo", { lang: "ar" });
  $("guess").onclick = () => keep("${GUESS}", { kind: "guess", value: 12 });
  window.standIn = { count, keep };
  show();
  parent.postMessage({ mkr: "read" }, "*");${code}
})();
</script>
</body>
</html>
`;

const tides = (n) => JSON.stringify({ note: "Invented numbers for a test.", tides: Array.from({ length: 60 }, (_, i) => ({ harbour: `Harbour ${i + 1}`, high_m: ((i * 7 + n) % 40) / 10, low_m: (i % 9) / 10 })) });
/** Everything the app reads, by path: the manifest and one front page beside two reports. */
export function research({ front = frontPage(), n = 1 } = {}) {
  const files = { [FRONT]: front, [REPORT]: tides(n), [OTHER]: JSON.stringify({ lamps: [{ street: "Invented Street", lit: 12 }] }) };
  const entry = (path) => { const b = Buffer.from(files[path]); return { path, bytes: b.length, sha256: createHash("sha256").update(b).digest("hex") }; };
  const product = (id, title, view, path) => ({ id, title, short: title, view, as_of: "2031-01-01", headline: "Invented for a test", files: [entry(path)] });
  const manifest = { schema: 1, published_at: "2031-01-01T03:00:00Z", products: [product("eyes", "Now", "eyes", FRONT), product("tides", "Tides", "tables", REPORT), product("lamps", "Lamps", "tables", OTHER)] };
  return Object.fromEntries(Object.entries({ ...files, "manifest.json": JSON.stringify(manifest) }).map(([p, t]) => [p, Buffer.from(t)]));
}
/** The files of the app that a release changes: its number, and the pages whose scripts its rules name. */
export function shell(pages, version = null) {
  const text = (p) => readFileSync(at("../" + p), "utf8"), now = text("version.js").match(/"([^"]+)"/)[1], v = version || now;
  const index = text("index.html");
  return Object.fromEntries(Object.entries({ "/index.html": index.replace(cspOf(index), () => withHashes(cspOf(index), hashesOf(...pages))), "/version.js": text("version.js").replace(now, v), "/sw.js": text("sw.js").replace(`v${now}"`, `v${v}"`) }).map(([p, t]) => [p, Buffer.from(t)]));
}