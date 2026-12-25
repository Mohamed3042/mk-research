// Dev only. Puts the hashes of the front page's own scripts and styles into the shell's CSP, so that exactly this page
// can run in the frame and nothing else can, and the rule for letters: the page carries its own inside the file (data:),
// the app loads its own ('self'). A release does this with dev/release.mjs; by hand:
//   node dev/eyes-hashes.mjs [page.html ...] [--check]        default page: ../mk-research-data/eyes/index.html
// --check changes nothing and fails when a script or style of a page, or the rule for letters, is missing.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { inlineCode } from "../rules.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const INDEX = join(HERE, "..", "index.html");
export const LETTERS = "font-src 'self' data:";
export const PUBLISHED = join(HERE, "..", "..", "mk-research-data", "eyes", "index.html");
const sha = (s) => `'sha256-${createHash("sha256").update(s, "utf8").digest("base64")}'`;
const rulesOf = (csp) => csp.split(";").map((d) => d.trim()).filter(Boolean);

/** The hashes of one page, or of several together. */
export function hashesOf(...pages) {
  const all = pages.map((html) => inlineCode(html)); // the same rule the app itself checks a page with
  const once = (k) => [...new Set(all.flatMap((code) => code[k].map(sha)))];
  return { script: once("script"), style: once("style") };
}
export const cspOf = (index) => index.match(/Content-Security-Policy" content="([^"]+)"/)?.[1] || "";
export function withHashes(csp, h) {
  const rules = rulesOf(csp).filter((d) => !/^font-src(\s|$)/.test(d)).map((d) => {
    const name = d.split(/\s+/)[0];
    const add = name === "script-src" ? h.script : name === "style-src" ? h.style : null;
    return add ? [...d.split(/\s+/).filter((x) => !x.startsWith("'sha256-")), ...add].join(" ") : d;
  });
  const at = rules.findIndex((d) => d.startsWith("style-src"));
  rules.splice(at < 0 ? rules.length : at, 0, LETTERS);
  return rules.join("; ");
}
/** What this CSP lacks for this page to run and to have its letters; an empty list means nothing. */
export function lacks(csp, html) {
  const h = hashesOf(html), rule = (name) => rulesOf(csp).find((d) => d.startsWith(name + " "))?.split(/\s+/) || [];
  const out = ["script", "style"].flatMap((k) => { const n = h[k].filter((x) => !rule(`${k}-src`).includes(x)).length; return n ? [`${n} of its ${k}s`] : []; });
  if (rulesOf(csp).find((d) => d.startsWith("font-src")) !== LETTERS) out.push(`the rule ${LETTERS}`);
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), named = args.filter((a) => !a.startsWith("--"));
  const pages = (named.length ? named : [PUBLISHED]).map((p) => readFileSync(p, "utf8"));
  const index = readFileSync(INDEX, "utf8"), old = cspOf(index);
  const missing = [...new Set(pages.flatMap((p) => lacks(old, p)))];
  if (args.includes("--check")) {
    console.log(missing.length ? `The CSP lacks ${missing.join(", ")}: run node dev/release.mjs` : "The CSP names this page's scripts and lets its letters in.");
    process.exitCode = missing.length ? 1 : 0;
  } else {
    const next = withHashes(old, hashesOf(...pages));
    if (old === next) console.log("The CSP is right already.");
    else { writeFileSync(INDEX, index.replace(old, () => next)); console.log("CSP updated:", next); }
  }
}
