// Dev only. One local server for the shell and a mock of GitHub's contents API over a data folder, so the app runs
// exactly as on Pages but against http://127.0.0.1:<port> (open /?api=http://127.0.0.1:<port>). Same origin, so the
// page's strict CSP ('self') holds without any change.
//   node dev/mock-api.mjs [--port 8765] [--data ../mk-research-data] [--expires-days N]
// The API needs "Authorization: Bearer test-token" (or wide-token: a key that also reaches another private repo;
// 401 otherwise), answers raw bytes, ETag / 304, can send GitHub's github-authentication-token-expiration header, and
// answers GET /user/repos?visibility=private like GitHub does for each key.
// Test controls: /__mock/fail?path=<file>&status=<code>[&remaining=0][&retry=60] makes one data path fail
// (no path = clear), /__mock/swbump changes sw.js so the browser sees a new app version.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve, sep, extname } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const SHELL_ROOT = resolve(HERE, "..");
const REPO = "Mohamed3042/mk-research-data";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };

function inside(root, rel) {
  const full = resolve(root, rel);
  return full === root || full.startsWith(root + sep) ? full : null;
}
function expiryHeader(days) {
  const d = new Date(Date.now() + days * 864e5);
  return d.toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");
}

export function start({ port = 8765, data = resolve(SHELL_ROOT, "..", "mk-research-data"), expiresDays = null, quiet = true } = {}) {
  // over: path -> bytes served instead of (or without) a file of the data; shell: the same for a file of the app ("/sw.js")
  const cfg = { data: resolve(data), expiresDays, hits: [], fail: null, over: {}, shell: {}, swBump: 0 };
  const KEYS = new Set(["test-token", "wide-token"]);
  const auth = (req) => { const m = /^Bearer (.+)$/.exec(req.headers.authorization || ""); return m && KEYS.has(m[1]) ? m[1] : ""; };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const path = decodeURIComponent(url.pathname);
    cfg.hits.push(path);
    if (!quiet) console.log(req.method, path);
    try {
      const api = `/repos/${REPO}/contents/`;
      if (path === "/user/repos") {
        const who = auth(req);
        if (!who) { res.writeHead(401, { "Content-Type": "application/json" }); return res.end('{"message":"Bad credentials"}'); }
        const mine = { full_name: REPO, private: true };
        const list = url.searchParams.get("visibility") === "private" ? (who === "wide-token" ? [mine, { full_name: "Mohamed3042/secret-notes", private: true }] : [mine]) : [mine];
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify(list.slice(0, +url.searchParams.get("per_page") || 30)));
      }
      if (path.startsWith(api)) {
        if (!auth(req)) {
          res.writeHead(401, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ message: "Bad credentials", status: "401" }));
        }
        const rel = path.slice(api.length);
        if (cfg.fail && cfg.fail.path === rel) {
          const h = { "Content-Type": "application/json" };
          if (cfg.fail.remaining != null) h["x-ratelimit-remaining"] = cfg.fail.remaining;
          if (cfg.fail.retry != null) h["retry-after"] = cfg.fail.retry;
          res.writeHead(cfg.fail.status, h);
          return res.end('{"message":"mock failure"}');
        }
        const full = inside(cfg.data, rel);
        if (!full || full.includes(`${sep}.git`)) { res.writeHead(404); return res.end('{"message":"Not Found"}'); }
        let body;
        try { body = cfg.over[rel]; if (!body) { if (!(await stat(full)).isFile()) throw new Error(); body = await readFile(full); } }
        catch { res.writeHead(404, { "Content-Type": "application/json" }); return res.end('{"message":"Not Found"}'); }
        const etag = `"${createHash("sha1").update(body).digest("hex")}"`;
        const headers = { "Content-Type": "application/vnd.github.raw", ETag: etag, "Cache-Control": "private, max-age=60" };
        if (cfg.expiresDays != null) headers["github-authentication-token-expiration"] = expiryHeader(cfg.expiresDays);
        if (req.headers["if-none-match"] === etag) { res.writeHead(304, headers); return res.end(); }
        res.writeHead(200, headers);
        return res.end(body);
      }
      if (path.startsWith("/__mock/")) { // test controls (dev only)
        if (path === "/__mock/expiry") { const d = url.searchParams.get("days"); cfg.expiresDays = d === "" || d == null ? null : +d; }
        if (path === "/__mock/fail") {
          const q = url.searchParams;
          cfg.fail = q.get("path") ? { path: q.get("path"), status: +q.get("status") || 404, remaining: q.get("remaining"), retry: q.get("retry") } : null;
        }
        if (path === "/__mock/swbump") cfg.swBump++;
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ ok: true, expiresDays: cfg.expiresDays }));
      }
      // the shell, as GitHub Pages would serve it (dev/ is not part of the app)
      if (path.startsWith("/dev/") || path.includes("/.")) { res.writeHead(404); return res.end("not here"); }
      const rel = path.endsWith("/") ? path + "index.html" : path;
      const full = inside(SHELL_ROOT, "." + rel);
      if (!full) { res.writeHead(404); return res.end(); }
      let body = cfg.shell[rel] || await readFile(full);
      if (rel === "/sw.js" && cfg.swBump) body = Buffer.concat([body, Buffer.from(`
// mock bump ${cfg.swBump}
`)]);
      res.writeHead(200, { "Content-Type": TYPES[extname(full)] || "application/octet-stream", "Cache-Control": "no-cache" });
      return res.end(body);
    } catch {
      res.writeHead(404); res.end("not found");
    }
  });
  return new Promise((ok) => server.listen(port, "127.0.0.1", () => ok({ server, cfg, port: server.address().port, close: () => new Promise((r) => server.close(r)) })));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const s = await start({ port: +arg("--port", 8765), data: arg("--data", resolve(SHELL_ROOT, "..", "mk-research-data")), expiresDays: arg("--expires-days", null) == null ? null : +arg("--expires-days"), quiet: false });
  console.log(`MK Research dev: http://127.0.0.1:${s.port}/?api=http://127.0.0.1:${s.port}  (key: test-token)`);
}
