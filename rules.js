// Pure rules: no DOM, no network. Key handling, error words, ranges, period numbers and formatting.

export const REPO = "Mohamed3042/mk-research-data";
export const REPO_NAME = REPO.split("/")[1];
// The same front page as a private page in his Claude account: opens with the Claude login, no key needed, and there
// "Ask anything" answers with a web search. Nobody else can open it.
export const OPEN_URL = "https://claude.ai/artifact/BnXpgFTyDvNvWyKHFBiL7o";
export const ASK_URL = OPEN_URL + "#ask";
export const TAGS = ["Confirmed", "Likely", "Unverified"];

// GitHub's own pre-filled form for a fine-grained token (docs: "Pre-filling fine-grained personal access token
// details using URL parameters"). The repository itself can't be pre-picked by URL, so that is the one step left.
export const KEY_URL = "https://github.com/settings/personal-access-tokens/new?" + new URLSearchParams({
  name: "MK Research (phone)",
  description: "Read-only key for the MK Research app. Reads mk-research-data only.",
  target_name: REPO.split("/")[0],
  expires_in: "366",
  contents: "read",
}).toString();
export const KEY_DAYS = 366;

export const ERRORS = {
  token: "That key is wrong or has expired. Get a new key, then paste it.",
  access: `This key can't see ${REPO_NAME}. Make the key again and pick that repository.`,
  "rate-limit": "GitHub's request limit is reached. Try again in a while.",
  offline: "You're offline. Showing the copy on this phone.",
  "github-unreachable": "GitHub can't be reached right now.",
  invalid: "The research data isn't readable. The last good copy is kept.",
  "no-key": "Copy the key on GitHub first, then tap Paste key.",
  "not-a-key": "That isn't a GitHub key. Copy the key on GitHub, then tap Paste key.",
  "clipboard-blocked": "This browser didn't allow pasting. Tap Paste key again and choose Paste.",
  "no-data": "No research on this phone yet.",
  file: "Part of the research couldn't be read just now. The last good copy is kept; the app tries again next time it opens.",
  "classic-key": `That is a classic key, which can reach all your repos. Tap Get key and make a fine-grained one for ${REPO_NAME} only.`,
  "wide-key": `This key can read other private repos. Make one for ${REPO_NAME} only.`,
  "key-check": "GitHub didn't say what this key can read, so it wasn't kept. Try Paste key again.",
};

// What a failed answer from GitHub means. Only the manifest decides "this key can't see the repo": a 404 on one data
// file (the publisher mid-push) is not a key problem, it keeps the last good copy and is tried again next open.
export function classify(status, { remaining = null, retryAfter = null, manifest = true } = {}) {
  if (status === 429) return "rate-limit";
  if (status === 403 && (String(remaining) === "0" || (retryAfter != null && retryAfter !== ""))) return "rate-limit";
  if (status === 401) return "token";
  if (manifest && (status === 403 || status === 404)) return "access";
  if (!manifest && status >= 400 && status < 500) return "file";
  return "github-unreachable";
}

export function cleanToken(t) {
  t = typeof t === "string" ? t.trim() : "";
  return t && !/[\s\r\n]/.test(t) && t.length < 400 ? t : "";
}
// What a pasted key must look like before it is even tried: fine-grained only (github_pat_...). Classic keys (ghp_,
// gho_, ...) reach every repo and sit in storage shared by every app on this origin, so they are refused outright.
// The dev mock's test keys pass only on this computer (dev = true).
export function looksLikeKey(t, dev = false) {
  t = cleanToken(t);
  if (!t) return false;
  if (/^github_pat_[A-Za-z0-9_]{20,}$/.test(t)) return true;
  return dev && !/^gh[a-z]_/.test(t) && /^[A-Za-z0-9_-]{6,80}$/.test(t);
}
// The answer of GET /user/repos?visibility=private: the key may list mk-research-data and nothing else.
export function onlyDataRepo(list) {
  if (!Array.isArray(list)) return false;
  return list.every((r) => String(r?.full_name || "").toLowerCase() === REPO.toLowerCase());
}

// "2026-12-20 10:00:00 UTC" (GitHub's github-authentication-token-expiration) -> ms, or 0.
export function parseExpiry(h) {
  if (!h) return 0;
  const m = String(h).match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return 0;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return Number.isFinite(t) ? t : 0;
}
// Expiry to warn about: { at, days, estimated } when it is within 30 days, else null.
// The main path is the estimate: the day the key was pasted + 366 days (the longest a fine-grained key lives).
// GitHub's github-authentication-token-expiration header is not CORS-exposed by api.github.com, so a browser normally
// can't read it; when it can (the dev mock, or GitHub exposing it later) it refines the date.
export function expiryEstimate(savedAt) { return savedAt ? savedAt + KEY_DAYS * 864e5 : 0; }
export function expiryWarning({ header = 0, savedAt = 0, now = Date.now() } = {}) {
  let at = expiryEstimate(savedAt), estimated = true;
  if (header) { at = header; estimated = false; }
  if (!at) return null;
  const days = Math.ceil((at - now) / 864e5);
  return days <= 30 ? { at, days, estimated } : null;
}

// ---------- the manifest ----------
export function validateManifest(m) {
  if (!m || m.schema !== 1 || !Array.isArray(m.products) || typeof m.published_at !== "string") throw new Error("invalid");
  const products = m.products.filter((p) => p && typeof p.id === "string" && /^[a-z0-9-]+$/.test(p.id) && Array.isArray(p.files))
    .map((p) => ({ ...p, title: String(p.title || p.id), short: String(p.short || p.title || p.id), view: String(p.view || ""),
      files: p.files.filter((f) => f && typeof f.path === "string" && /^[A-Za-z0-9._/-]+$/.test(f.path) && !f.path.includes("..")
        && f.path.startsWith(p.id + "/") && /^[0-9a-f]{64}$/.test(f.sha256)) }));
  return { ...m, products };
}
// Which files must be fetched for the new manifest, given the sha256 of each file held now.
export function filesToFetch(manifest, held) {
  const out = [];
  for (const p of manifest.products) for (const f of p.files) if (held.get(f.path) !== f.sha256) out.push(f);
  return out;
}
export function changedProducts(oldM, newM) {
  if (!oldM) return [];
  const old = new Map(oldM.products.map((p) => [p.id, new Map(p.files.map((f) => [f.path, f.sha256]))]));
  return newM.products.filter((p) => {
    const o = old.get(p.id);
    return !o || o.size !== p.files.length || p.files.some((f) => o.get(f.path) !== f.sha256);
  }).map((p) => p.id);
}

// ---------- the front page and the CSP ----------
// The scripts and styles a page carries in itself, as the browser hashes them. Blocks of data (JSON) never run.
export function inlineCode(html) {
  const all = (tag) => [...html.matchAll(new RegExp(`<${tag}(\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "gi"))]
    .filter((m) => !/\bsrc=|application\/json/i.test(m[1] || "")).map((m) => m[2].replace(/\r\n?/g, "\n"));
  return { script: all("script"), style: all("style") };
}
// Does this CSP name every one of them? If not, the browser blocks the page and the screen stays empty.
export async function cspNames(csp, html) {
  const code = inlineCode(html);
  for (const [name, texts] of [["script-src", code.script], ["style-src", code.style]]) {
    const named = csp.split(";").map((d) => d.trim().split(/\s+/)).find((d) => d[0] === name) || [];
    for (const text of texts) {
      const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
      if (!named.includes(`'sha256-${btoa(String.fromCharCode(...h))}'`)) return false;
    }
  }
  return true;
}

// ---------- time and ranges ----------
export const year = (d) => +String(d).slice(0, 4);
export function presets(minY, maxY) {
  const list = [[2010, 2014], [2015, 2019], [2019, 2023], [2024, Math.max(2026, maxY)]]
    .filter(([a, b]) => b >= minY && a <= maxY)
    .map(([a, b]) => ({ from: Math.max(a, minY), to: Math.min(b, maxY), label: `${String(a).slice(2)}–${String(b).slice(2)}` }));
  list.push({ from: minY, to: maxY, label: "All" });
  return list;
}
export function clampRange(r, minY, maxY) {
  let from = Math.round(+r?.from), to = Math.round(+r?.to);
  if (!Number.isFinite(from)) from = minY;
  if (!Number.isFinite(to)) to = maxY;
  from = Math.min(Math.max(from, minY), maxY);
  to = Math.min(Math.max(to, minY), maxY);
  if (from > to) [from, to] = [to, from];
  return { from, to };
}
export const inRange = (date, r) => { const y = year(date); return y >= r.from && y <= r.to; };

// Points of a columnar series inside the range (and Confirmed only, when asked).
export function slice(s, r, confirmedOnly = false) {
  const pts = [];
  for (let i = 0; i < s.dates.length; i++) {
    if (!inRange(s.dates[i], r)) continue;
    const tag = s.tags?.[i] || "Unverified";
    if (confirmedOnly && tag !== "Confirmed") continue;
    const v = s.values[i];
    if (typeof v === "number" && Number.isFinite(v)) pts.push({ d: s.dates[i], v, tag });
  }
  return pts;
}
export const isRate = (unit) => /%|percent|per cent/i.test(unit || "") && !/index|respondents/i.test(unit || "");
// Start, end, change, high and low inside the range.
export function periodStats(s, r, confirmedOnly = false) {
  const pts = slice(s, r, confirmedOnly);
  if (!pts.length) return null;
  const start = pts[0], end = pts[pts.length - 1];
  let hi = pts[0], lo = pts[0];
  for (const p of pts) { if (p.v > hi.v) hi = p; if (p.v < lo.v) lo = p; }
  const change = end.v - start.v;
  const pct = start.v !== 0 && !isRate(s.unit) ? (change / Math.abs(start.v)) * 100 : null;
  const worst = pts.some((p) => p.tag === "Unverified") ? "Unverified" : pts.some((p) => p.tag === "Likely") ? "Likely" : "Confirmed";
  return { n: pts.length, start, end, hi, lo, change, pct, rate: isRate(s.unit), tag: worst };
}

// ---------- formatting ----------
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function fmtDate(d, freq) {
  const s = String(d || "");
  const y = s.slice(0, 4), m = +s.slice(5, 7), day = +s.slice(8, 10);
  if (!y) return "";
  if (freq === "A" || freq === "FY") return y;
  if (freq === "Q") return `Q${Math.floor((m - 1) / 3) + 1} ${y}`;
  if (freq === "D") return `${day} ${MON[m - 1]} ${y}`;
  return m ? `${MON[m - 1]} ${y}` : y;
}
export function fmtDay(d) {
  const s = String(d || "");
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return s;
  const [y, m, day] = s.slice(0, 10).split("-").map(Number);
  return `${day} ${MON[m - 1]} ${y}`;
}
export function fmtNum(v, digits) {
  if (v == null || !Number.isFinite(v)) return "–";
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toFixed(a >= 1e10 ? 0 : 1) + "B";
  if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + "M";
  if (a >= 1e4) return Math.round(v).toLocaleString("en-US");
  const d = digits ?? (a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 1 : 2);
  return v.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: d });
}
export function fmtVal(v, unit) {
  const n = fmtNum(v);
  return isRate(unit) && n !== "–" ? n + "%" : n;
}
export function fmtChange(st) {
  if (!st) return "–";
  const sign = st.change > 0 ? "+" : st.change < 0 ? "−" : "±";
  const abs = fmtNum(Math.abs(st.change));
  if (st.rate) return `${sign}${abs} pts`;
  return st.pct != null ? `${sign}${abs} (${sign}${fmtNum(Math.abs(st.pct), 0)}%)` : `${sign}${abs}`;
}
export function ago(ms, now = Date.now()) {
  if (!ms) return "never";
  const m = Math.max(0, Math.round((now - ms) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}
export function publishedWords(iso) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  const d = new Date(t);
  return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
export const tagLetter = (t) => (t === "Confirmed" ? "C" : t === "Likely" ? "L" : "U");
export function normTag(t) {
  const s = String(t || "").toLowerCase();
  if (!s || /guess|unverified|unknown/.test(s)) return "Unverified";
  if (/^likely| likely/.test(s)) return "Likely";
  if (/^confirmed/.test(s)) return "Confirmed";
  return "Unverified";
}
// The trust word the research wrote at the end of a sentence ("... [Likely]").
export function trailingTag(text) {
  const m = [...String(text || "").matchAll(/\[(Confirmed|Likely|Guess|Unverified)([^\[\]]{0,80})\]/g)];
  return m.length ? normTag(m[m.length - 1][1] + m[m.length - 1][2]) : null;
}
export const stripTags = (text) => String(text || "").replace(/\s*\[(Confirmed|Likely|Guess|Unverified)[^\[\]]{0,80}\]/g, "").trim();
export function familyHue(name, families = []) {
  const i = families.indexOf(name);
  if (i >= 0) return (i % 8) + 1;
  let h = 0;
  for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (h % 8) + 1;
}
export function shortFamily(f) {
  return String(f || "").replace(/^Postings: /, "").replace(/ labour market$/, "").replace(/ & /g, " & ");
}
export const fmtYears = (r) => (r.from === r.to ? `${r.from}` : `${r.from}–${r.to}`);
// Followers the way people say them: 4.47M, 234K, 950. Unknown (null, -1, not a number) is "?", never a number.
export function fmtFollowers(v) {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return "?";
  const units = [[1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (let i = 0; i < units.length; i++) {
    const [div, suf] = units[i];
    if (v >= div * 0.9995) {
      const x = v / div;
      let s = x >= 100 ? String(Math.round(x)) : String(+x.toPrecision(3));
      if (+s >= 1000 && i > 0) { const [d2, s2] = units[i - 1]; return String(+(v / d2).toPrecision(3)) + s2; }
      return s + suf;
    }
  }
  return String(Math.round(v));
}
// Only https: addresses become links; anything else (http:, javascript:, data:, a bare word) stays plain text.
export const isHttps = (s) => typeof s === "string" && /^https:\/\/[^\s"<>]+$/i.test(s.trim());
