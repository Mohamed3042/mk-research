// Offline shell: the app opens with no network at all; the research itself lives in IndexedDB (store.js).
// It caches only the public shell listed here: never the data API, never GitHub, never a request that carries a key,
// never anything under dev/. Bump SHELL (and version.js) on every change so phones pick up the new shell.
// Every shell file, the page included, comes from this one versioned cache: no refresh-behind, so old and new files
// never mix. A new version installs into its own cache and waits until the app's "New version: tap to reload".
const SHELL = "mkr-shell-v1.5.0";
const FILES = [
  "./", "./index.html", "./app.css", "./app.js", "./version.js", "./rules.js", "./store.js", "./ui.js", "./charts.js", "./sanitize.js",
  "./views/timeseries.js", "./views/print.js", "./views/report.js", "./views/collections.js", "./views/playbook.js", "./views/generic.js", "./views/eyes.js", "./views/door.js",
  "./manifest.webmanifest", "./icons/icon.svg", "./icons/icon-192.png", "./icons/apple-touch-icon.png",
  "./fonts/dm-sans-latin-400-normal.woff2", "./fonts/dm-sans-latin-600-normal.woff2", "./fonts/cormorant-garamond-latin-500-normal.woff2",
];
const ROOT = new URL("./", self.location).href;
const OWN = new Set(FILES.map((f) => new URL(f, ROOT).href));

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))));
});

self.addEventListener("message", (e) => {
  if (e.data?.type === "skip-waiting") self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith("mkr-shell-") && k !== SHELL).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || req.headers.has("authorization")) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    // the page itself: this version's cached copy (instant, offline, same version as every other shell file)
    e.respondWith(caches.open(SHELL).then(async (c) => (await c.match("./index.html"))
      || fetch(req).catch(() => new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain" } }))));
    return;
  }
  const clean = url.origin + url.pathname;
  if (!OWN.has(clean)) return;
  e.respondWith(caches.open(SHELL).then(async (c) => (await c.match(clean)) || fetch(req)));
});
