// Dev only. Fails if the public shell repo holds anything it must not: research data (company, creator and rival
// names, social handles, series ids, event titles), Windows paths, GitHub keys, or files over 1 MB.
//   node dev/leak-check.mjs [--data ../mk-research-data]
// Scans every file git would publish (tracked + untracked, minus .gitignore).
import { execFileSync } from "node:child_process";
import { readFileSync, statSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve, extname } from "node:path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const DATA = resolve(arg("--data", join(ROOT, "..", "mk-research-data")));
const EXAMPLES = new Set([]); // series ids allowed in docs/tests as examples (none needed today)
const TEXT = new Set([".js", ".mjs", ".css", ".html", ".json", ".md", ".webmanifest", ".svg", ".txt", ".py", ".cmd", ".yml", ".yaml", ""]);

const files = execFileSync("git", ["-C", ROOT, "ls-files", "-co", "--exclude-standard"], { encoding: "utf8" }).split("\n").filter(Boolean);
const problems = [];

// what counts as data: names and ids from the data clone
const names = new Set(), ids = new Set(), titles = new Set(), handles = new Set();
if (existsSync(join(DATA, "manifest.json"))) {
  const j = (p) => JSON.parse(readFileSync(join(DATA, p), "utf8"));
  try { for (const c of j("ai-egypt/data.json").companies || []) if (c.name && c.name.length >= 5) names.add(c.name.split(" (")[0].trim()); } catch { /* product missing */ }
  try { for (const s of j("jobs/key_series.json").series) ids.add(s.id); } catch { /* */ }
  try { for (const f of readdirSync(join(DATA, "jobs/core"))) for (const s of j(`jobs/core/${f}`).series) ids.add(s.id); } catch { /* */ }
  try { for (const e of j("jobs/events.json").events) if (e.title.length > 24) titles.add(e.title); } catch { /* */ }
  // AI creators + market: creator, builder, rival and discovered names, and their social handles
  try {
    for (const c of j("ai-market/data.json").collections || []) {
      if (!["creators", "builders", "rivals", "discovered"].includes(c.id) || !c.file) continue;
      for (const r of j(`ai-market/${c.file}`)) {
        for (const n of [r.name, ...(r.other_names || [])]) {
          const base = String(n || "").split(" (")[0].trim();
          if (base.length >= 5) names.add(base);
        }
        const hs = [...(r.platforms || []), ...(r.social || [])].map((p) => p?.handle);
        for (const v of Object.values(r.handles || {})) hs.push(...(Array.isArray(v) ? v : [v]));
        for (const h of hs) {
          const m = String(h || "").trim().match(/^@?([A-Za-z0-9_.]{6,40})$/);
          if (m && !/^(unverified|unknown|none|youtube|tiktok|instagram|facebook|linkedin|twitter|threads|telegram|snapchat|website|github|linktree|channel|profile)$/i.test(m[1])) handles.add(m[1].replace(/\.$/, ""));
        }
      }
    }
  } catch { /* product missing */ }
} else problems.push(`no data clone at ${DATA}: can't check for data names (pass --data)`);
// a few generic words that are also company names would be false alarms
const COMMON = new Set(["Vodafone", "Microsoft", "Google", "Amazon", "Oracle", "Orange", "Valeo", "Deloitte", "Siemens", "Huawei", "Ericsson", "Capgemini", "Konecta", "Telecom Egypt"]);

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const nameRe = [...names].filter((n) => !COMMON.has(n)).map((n) => [n, new RegExp(`(^|[^A-Za-z0-9])${esc(n)}([^A-Za-z0-9]|$)`)]);
const handleRe = [...handles].filter((h) => !COMMON.has(h)).map((h) => [h, new RegExp(`(^|[^A-Za-z0-9_])@?${esc(h)}([^A-Za-z0-9_]|$)`, "i")]);

for (const f of files) {
  const full = join(ROOT, f);
  if (!existsSync(full)) continue;
  const size = statSync(full).size;
  if (size > 1_000_000) problems.push(`${f}: ${size} bytes (over 1 MB)`);
  if (!TEXT.has(extname(f).toLowerCase())) continue;
  const text = readFileSync(full, "utf8");
  if (/\b[A-Z]:[\\/](Users|data|Program|Windows)/i.test(text) || /\b[CD]:\\\\?[A-Za-z]/.test(text)) problems.push(`${f}: has a Windows path`);
  if (/github_pat_[A-Za-z0-9_]{30,}|gh[pousr]_[A-Za-z0-9]{30,}/.test(text)) problems.push(`${f}: has something that looks like a GitHub key`);
  for (const id of ids) if (!EXAMPLES.has(id) && text.includes(id)) { problems.push(`${f}: has series id ${id}`); break; }
  for (const [n, re] of nameRe) if (re.test(text)) { problems.push(`${f}: has a name from the data "${n}"`); break; }
  for (const [h, re] of handleRe) if (re.test(text)) { problems.push(`${f}: has a handle from the data "${h}"`); break; }
  for (const t of titles) if (text.includes(t)) { problems.push(`${f}: has event title "${t.slice(0, 40)}…"`); break; }
}

console.log(`leak check: ${files.length} files, against ${names.size} names (companies, creators, rivals), ${handles.size} handles, ${ids.size} series ids, ${titles.size} event titles`);
if (problems.length) { for (const p of problems) console.log("FAIL ", p); process.exit(1); }
console.log("PASS  nothing from the data, no paths, no keys, no file over 1 MB");
