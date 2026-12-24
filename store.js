// Where the research comes from.
// The data lives in a private repo, read with a read-only fine-grained key pasted once on this phone. The key lives in
// localStorage and is sent only in the Authorization header to api.github.com; it never goes into a URL, a cache key
// or a log. What was read is kept in IndexedDB, so the app opens offline with the last good copy.
import * as R from "./rules.js";

const K = { token: "mkr.token", savedAt: "mkr.tokenSavedAt", expiry: "mkr.tokenExpiry", etag: "mkr.etag", checked: "mkr.checked", api: "mkr.devApi" };
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* blocked */ } },
};

export class SourceError extends Error {
  constructor(code) { super(R.ERRORS[code] || R.ERRORS.invalid); this.name = "SourceError"; this.code = code; }
}

// ---------- dev mode: only on this computer ----------
// ?api=http://127.0.0.1:<port> points the app at the dev mock (dev/mock-api.mjs). Ignored anywhere but localhost.
const LOCAL = /^(localhost|127\.0\.0\.1)$/;
function devApi() {
  const loc = globalThis.location;
  if (!loc || !LOCAL.test(loc.hostname)) return "";
  const fromUrl = new URLSearchParams(loc.search).get("api");
  const v = fromUrl || (() => { try { return sessionStorage.getItem(K.api) || ""; } catch { return ""; } })();
  try {
    const u = new URL(v);
    if (!LOCAL.test(u.hostname) || !/^https?:$/.test(u.protocol)) return "";
    try { sessionStorage.setItem(K.api, u.origin); } catch { /* fine */ }
    return u.origin;
  } catch { return ""; }
}
export const DEV = devApi();
const API = DEV || "https://api.github.com";
const contents = (path) => `${API}/repos/${R.REPO}/contents/` + path.split("/").map(encodeURIComponent).join("/");
const REPOS_URL = `${API}/user/repos?visibility=private&per_page=5`;

// ---------- the key ----------
export const token = () => R.cleanToken(ls.get(K.token));
export function saveToken(value, expiry = 0) {
  const t = R.cleanToken(value);
  if (!t) throw new SourceError("not-a-key");
  ls.set(K.token, t);
  ls.set(K.savedAt, String(Date.now()));
  if (expiry) ls.set(K.expiry, String(expiry)); else ls.del(K.expiry);
}
export function keyInfo() {
  return { saved: !!token(), savedAt: +ls.get(K.savedAt) || 0, expiry: +ls.get(K.expiry) || 0 };
}
export function expiryWarning() {
  const i = keyInfo();
  return i.saved ? R.expiryWarning({ header: i.expiry, savedAt: i.savedAt }) : null;
}

async function gh(path, { tok = token(), etag, url = "", accept = "application/vnd.github.raw" } = {}) {
  if (globalThis.navigator?.onLine === false) throw new SourceError("offline");
  const t = R.cleanToken(tok);
  if (!t) throw new SourceError("token");
  const headers = { Authorization: `Bearer ${t}`, Accept: accept, "X-GitHub-Api-Version": "2022-11-28" };
  if (etag) headers["If-None-Match"] = etag;
  let res;
  try {
    res = await fetch(url || contents(path), { headers, cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" });
  } catch { throw new SourceError(globalThis.navigator?.onLine === false ? "offline" : "github-unreachable"); }
  // GitHub names the key's end date on every answer, but doesn't CORS-expose it: usually null here. When it can be
  // read it refines the paste-date estimate (rules.js expiryWarning).
  const exp = R.parseExpiry(res.headers.get("github-authentication-token-expiration"));
  if (exp && tok === token()) ls.set(K.expiry, String(exp));
  if (res.status === 304) return null;
  if (!res.ok) {
    throw new SourceError(R.classify(res.status, { remaining: res.headers.get("x-ratelimit-remaining"),
      retryAfter: res.headers.get("retry-after"), manifest: !url && path === "manifest.json" }));
  }
  return res;
}

// Can this key read the manifest, and nothing else private? Used before a pasted key is kept.
// The key sits in localStorage, which every app on this origin can read, so a key that reaches other private repos
// is refused: GET /user/repos?visibility=private must list mk-research-data only.
export async function tryKey(value) {
  try {
    const res = await gh("manifest.json", { tok: value });
    try { R.validateManifest(await res.json()); } catch { throw new SourceError("invalid"); }
    const exp = R.parseExpiry(res.headers.get("github-authentication-token-expiration"));
    let list;
    try {
      const r = await gh("", { tok: value, url: REPOS_URL, accept: "application/vnd.github+json" });
      list = await r.json();
    } catch (e) {
      throw new SourceError(["offline", "rate-limit", "github-unreachable", "token"].includes(e.code) ? e.code : "key-check");
    }
    if (!Array.isArray(list)) throw new SourceError("key-check");
    if (!R.onlyDataRepo(list)) throw new SourceError("wide-key");
    return { ok: true, expiry: exp };
  } catch (e) { return { ok: false, code: e.code || "invalid", message: e.code ? e.message : R.ERRORS.invalid }; }
}

// ---------- IndexedDB: files by path, plus the manifest ----------
let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open("mk-research", 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains("files")) d.createObjectStore("files", { keyPath: "path" });
        if (!d.objectStoreNames.contains("meta")) d.createObjectStore("meta");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}
const done = (tx) => new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error("abort")); });
const ask = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

const S = { manifest: null, parsed: new Map(), syncing: null, lastError: "", lastCode: "" };
export const events = new EventTarget();
const emit = (type, detail) => events.dispatchEvent(new CustomEvent(type, { detail }));

export async function init() {
  // a key kept by an older version that this one would refuse (a classic ghp_/gho_ key) is dropped, with what it read
  const kept = R.cleanToken(ls.get(K.token));
  if (kept && !R.looksLikeKey(kept, !!DEV)) await forget();
  try {
    const d = await db();
    S.manifest = (await ask(d.transaction("meta").objectStore("meta").get("manifest"))) || null;
  } catch { S.manifest = null; }
  return S.manifest;
}
export const manifest = () => S.manifest;
export const product = (id) => S.manifest?.products.find((p) => p.id === id) || null;
export const lastChecked = () => +ls.get(K.checked) || 0;
export const status = () => ({ error: S.lastError, code: S.lastCode, syncing: !!S.syncing });
export const hasFile = (path) => !!S.manifest?.products.some((p) => p.files.some((f) => f.path === path));

/** A stored file with its own checksum: { path, sha256, body }. */
export async function file(path) {
  const d = await db();
  const row = await ask(d.transaction("files").objectStore("files").get(path));
  if (!row) throw new SourceError("no-data");
  return row;
}
export const text = async (path) => (await file(path)).body;
export async function json(path) {
  if (S.parsed.has(path)) return S.parsed.get(path);
  const v = JSON.parse(await text(path));
  S.parsed.set(path, v);
  return v;
}

async function sha256(buf) {
  const h = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function pool(jobs, n = 4) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, async () => { while (i < jobs.length) { const j = i++; out[j] = await jobs[j](); } }));
  return out;
}

// Fetch the manifest, download only files whose sha256 changed, check every byte, then swap in one transaction.
// Any failure leaves the last good copy untouched.
export function sync({ force = false } = {}) {
  if (S.syncing) return S.syncing;
  S.syncing = (async () => {
    emit("state");
    try {
      const res = await gh("manifest.json", { etag: !force && S.manifest ? ls.get(K.etag) : null });
      ls.set(K.checked, String(Date.now()));
      if (!res) { S.lastError = ""; S.lastCode = ""; return { changed: [] }; }
      let next;
      try { next = R.validateManifest(await res.json()); } catch { throw new SourceError("invalid"); }
      const etag = res.headers.get("etag");
      const d = await db();
      const held = new Map();
      await new Promise((resolve, reject) => {
        const req = d.transaction("files").objectStore("files").openCursor();
        req.onsuccess = () => { const c = req.result; if (!c) return resolve(); held.set(c.value.path, c.value.sha256); c.continue(); };
        req.onerror = () => reject(req.error);
      });
      const need = R.filesToFetch(next, held);
      const got = await pool(need.map((f) => async () => {
        const r = await gh(f.path);
        const buf = await r.arrayBuffer();
        if ((await sha256(buf)) !== f.sha256) throw new SourceError("invalid");
        return { path: f.path, sha256: f.sha256, body: new TextDecoder().decode(buf) };
      }));
      const keep = new Set(next.products.flatMap((p) => p.files.map((f) => f.path)));
      const tx = d.transaction(["files", "meta"], "readwrite");
      const files = tx.objectStore("files");
      for (const g of got) files.put(g);
      for (const p of held.keys()) if (!keep.has(p)) files.delete(p);
      tx.objectStore("meta").put(next, "manifest");
      await done(tx);
      const changed = R.changedProducts(S.manifest, next);
      const first = !S.manifest;
      S.manifest = next;
      for (const g of got) S.parsed.delete(g.path);
      if (etag) ls.set(K.etag, etag);
      S.lastError = ""; S.lastCode = "";
      if (got.length || first) emit("data", { changed, first });
      return { changed, first };
    } catch (e) {
      S.lastError = e.message || R.ERRORS.invalid;
      S.lastCode = e.code || "invalid";
      return { error: S.lastCode };
    } finally {
      S.syncing = null;
      emit("state");
    }
  })();
  return S.syncing;
}

// Forget the key and everything read with it. marks: also what he marked on the front page (kept by views/door.js), when he
// asked for it himself; a key this app refuses goes without that. The front page must have left the screen before.
export async function forget({ marks = false } = {}) {
  for (const k of Object.values(K)) if (k !== K.api) ls.del(k);
  if (marks) ls.del("mkr-kept");
  S.manifest = null; S.parsed.clear(); S.lastError = ""; S.lastCode = "";
  try {
    const d = await db();
    const tx = d.transaction(["files", "meta"], "readwrite");
    tx.objectStore("files").clear();
    tx.objectStore("meta").clear();
    await done(tx);
  } catch { /* nothing kept */ }
  emit("state");
}

export async function storageInfo() {
  let persisted = false, usage = 0;
  try { persisted = await navigator.storage?.persisted?.(); } catch { /* unknown */ }
  try { usage = (await navigator.storage?.estimate?.())?.usage || 0; } catch { /* unknown */ }
  return { persisted, usage };
}
export async function persist() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* not offered */ }
}
