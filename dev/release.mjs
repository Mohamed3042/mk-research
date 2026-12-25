// Dev only. The release of a new front page, in one command:
//   node dev/release.mjs <app.html> [--before <page that is live now>] [--dry]
// writes the new page's hashes and the rule for letters into index.html, keeps the page that is live now named beside them (so
// the new app still runs it until the new data is there), gives version.js and sw.js the next number unless they are ahead of
// the live app already, and runs the leak check. It commits nothing and sends nothing; it prints what comes next. What is live now
// it fetches itself, from this repository and from the data beside it (../mk-research-data); it stops when it cannot, when a folder
// on this PC is behind, or when no live page is there. With --before the live page is the one you name, and the data is not asked.
//   node dev/release.mjs <app.html> --live [address] [--wait <minutes>]
// looks whether the live app already runs this page. Only then may the data go out: an app that does not know a page cannot show it.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { REPO, inlineCode } from "../rules.js";
import { cspOf, hashesOf, lacks, withHashes } from "./eyes-hashes.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), ".."), DATA = resolve(ROOT, "..", "mk-research-data");
const HOME = `https://${REPO.split("/")[0].toLowerCase()}.github.io/mk-research/`;
const numberIn = (text) => text?.match(/VERSION = "(\d+\.\d+\.\d+)"/)?.[1] || "";
const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

/** git in this folder: its answer, null when it fails. It asks for no password, and a page of several MB is no error. */
const git = (dir, ...a) => { try { return execFileSync("git", ["-C", dir, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 90000, maxBuffer: 1e8, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }); } catch { return null; } };
/** What is live at this minute, not when this PC last looked: {number, page}. Throws with the reason when that is not certain. An old number reaches
 *  no phone, and a live page that the new app does not name is dead on every phone until the new data is there. data "": the page is named by hand. */
function online(app, data) {
  for (const [dir, what] of [[app, "app"], [data, "data"]].filter(([dir]) => dir)) {
    if (git(dir, "fetch", "--quiet", "origin", "main") === null) throw new Error(`the ${what} could not be fetched from GitHub, so what is live now is not known. Nothing was changed; try again when the internet is there`);
    if (git(dir, "merge-base", "--is-ancestor", "origin/main", "HEAD") === null) throw new Error(`the ${what} online is ahead of its folder on this PC: pull it first (git pull origin main)`);
  }
  const number = numberIn(git(app, "show", "origin/main:version.js")), page = data ? git(data, "show", "origin/main:eyes/index.html") : "";
  if (!number) throw new Error("the live app names no version");
  if (data && !page) throw new Error("no live page found in the data: name it with --before <page>");
  return { number, page };
}
/** Is this a page that may be released? Says why not. */
export function wrongWith(page) {
  const limit = Number(page.match(/<meta name="mkr-limit" content="(\d+)">/)?.[1]) || 5e6, size = Buffer.byteLength(page);
  if (!/^\s*<!doctype html/i.test(page)) return "it is not a page";
  if (!inlineCode(page).script.length) return "it carries no script of its own";
  if (/id="test-data"/.test(page)) return "it was built on test data: build it with --bare";
  if (size > limit) return `it has ${size} bytes, ${limit} are allowed`;
  return "";
}
/** The three files of the app after the release. o: {index, version, sw} as texts, page, before (the live page or ""), live (its number or "") */
export function plan({ index, version, sw, page, before = "", live = "" }) {
  const no = wrongWith(page); if (no) throw new Error(`the page cannot be released: ${no}`);
  const now = numberIn(version); if (!now || !sw.includes(`"mkr-shell-v${now}"`)) throw new Error("version.js and sw.js do not carry the same number");
  const csp = cspOf(index), next = withHashes(csp, before ? hashesOf(page, before) : hashesOf(page));
  const number = live && !newer(now, live) ? live.replace(/\d+$/, (n) => +n + 1) : now;
  const out = { index: index.replace(csp, () => next), version: version.replace(now, number), sw: sw.replace(`"mkr-shell-v${now}"`, `"mkr-shell-v${number}"`), number };
  const gap = [page, before].filter(Boolean).flatMap((p) => lacks(cspOf(out.index), p)); if (gap.length) throw new Error(`the CSP would lack ${gap.join(", ")}`);
  return out;
}
/** Does the app at this address run this page, with this number? */
export async function look({ address, page, number }) {
  const get = async (p) => { const r = await fetch(new URL(p, address), { cache: "no-store" }); if (!r.ok) throw new Error(`${p || "the app"} answers ${r.status}`); return r.text(); };
  try {
    const [index, sw] = await Promise.all([get(""), get("sw.js")]);
    if (!sw.includes(`"mkr-shell-v${number}"`)) return `the live app is ${sw.match(/mkr-shell-v([\d.]+)/)?.[1] || "unknown"}, not ${number} yet`;
    const gap = lacks(cspOf(index), page); return gap.length ? `the live app lacks ${gap.join(", ")}` : "";
  } catch (e) { return e.message; }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), arg = (k) => { const i = args.indexOf(k); return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : ""; };
  const stop = (why) => { console.log(`NO  ${why}`); process.exit(1); };
  const file = args[0]; if (!file || file.startsWith("--") || !existsSync(file)) stop("usage: node dev/release.mjs <app.html> [--before <page>] [--dry] | --live [address] [--wait <minutes>]");
  const page = readFileSync(file, "utf8"), read = (f) => readFileSync(join(ROOT, f), "utf8");

  if (args.includes("--live")) {
    const address = arg("--live") || HOME, number = numberIn(read("version.js")), until = Date.now() + (Number(arg("--wait")) || 0) * 60000;
    let why = await look({ address, page, number });
    while (why && Date.now() < until) { console.log(`not yet: ${why}`); await new Promise((ok) => setTimeout(ok, 15000)); why = await look({ address, page, number }); }
    if (why) stop(`${why}. The data must wait`);
    console.log(`YES  the live app ${number} runs this page: now the data may go out.`);
  } else {
    const named = arg("--before");
    let r, live; try { live = online(ROOT, named ? "" : DATA); r = plan({ index: read("index.html"), version: read("version.js"), sw: read("sw.js"), page, before: named ? readFileSync(named, "utf8") : live.page, live: live.number }); } catch (e) { stop(e.message); }
    console.log(`${args.includes("--dry") ? "WOULD BE" : "WRITTEN"}  app ${r.number} (live now: ${live.number}), ${hashesOf(page).script.length} scripts and ${hashesOf(page).style.length} styles of the new page, ${named ? "the page you named" : "the live page"} still named beside it`);
    if (args.includes("--dry")) process.exit(0);
    for (const [f, t] of [["index.html", r.index], ["version.js", r.version], ["sw.js", r.sw]]) if (read(f) !== t) writeFileSync(join(ROOT, f), t);
    try { console.log(execFileSync(process.execPath, [join(ROOT, "dev", "leak-check.mjs")], { encoding: "utf8" }).trim()); } catch (e) { stop(`leak check: ${String(e.stdout || e.message).trim()}`); }
    console.log(`NEXT  1. the tests, commit, push, merge: the app goes out first
      2. node dev/release.mjs ${file} --live --wait 15        waits until the live app runs this page
      3. only after its YES: the data (night/WRITE.md in the data folder, steps 1 to 3)`);
  }
}
