// Dev only. Puts the hashes of the front page's own scripts and styles into the shell's CSP, so that exactly this page
// can run in the frame and nothing else can. Run it with every new version of the page, then bump version.js and sw.js.
//   node dev/eyes-hashes.mjs [../mk-research-data/eyes/index.html] [--check]
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const INDEX = join(HERE, "..", "index.html");
const sha = (s) => `'sha256-${createHash("sha256").update(s, "utf8").digest("base64")}'`;

export function hashesOf(html) {
  const all = (tag) => [...html.matchAll(new RegExp(`<${tag}(\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "gi"))]
    .filter((m) => !/\bsrc=|application\/json/i.test(m[1] || "")).map((m) => sha(m[2].replace(/\r\n?/g, "\n")));
  return { script: all("script"), style: all("style") };
}
export const cspOf = (index) => index.match(/Content-Security-Policy" content="([^"]+)"/)?.[1] || "";
export function withHashes(csp, h) {
  return csp.split(";").map((d) => d.trim()).map((d) => {
    const name = d.split(/\s+/)[0];
    const add = name === "script-src" ? h.script : name === "style-src" ? h.style : null;
    return add ? [...d.split(/\s+/).filter((x) => !x.startsWith("'sha256-")), ...add].join(" ") : d;
  }).join("; ");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const page = args.find((a) => !a.startsWith("--")) || join(HERE, "..", "..", "mk-research-data", "eyes", "index.html");
  const index = readFileSync(INDEX, "utf8");
  const old = cspOf(index);
  const next = withHashes(old, hashesOf(readFileSync(page, "utf8")));
  if (old === next) console.log("CSP already names this page's scripts.");
  else if (args.includes("--check")) { console.log("CSP does not name this page's scripts: run node dev/eyes-hashes.mjs"); process.exitCode = 1; }
  else { writeFileSync(INDEX, index.replace(old, () => next)); console.log("CSP updated:", next); }
}
