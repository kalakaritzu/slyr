// Minion Rush: the project's own worker (below, unchanged) with one addition: whatever it asks this site for under
// this folder is read from the project's GitHub copy instead, so the game runs on this site.
const CFG = {"base": "https://raw.githubusercontent.com/ZZ-games/minion-rush/91a2268c02b5cba1f30f9b6708ec5a2a2a4a273e/", "alt": "https://zz-games.github.io/minion-rush/", "id": "minionrush"};
const SHIM = "(function(){var P=" + JSON.stringify(CFG.id + ":") + ";var F=IDBFactory.prototype,op=F.open,del=F.deleteDatabase,dbs=F.databases;F.open=function(n){var a=[].slice.call(arguments);a[0]=P+n;return op.apply(this,a)};F.deleteDatabase=function(n){var a=[].slice.call(arguments);a[0]=P+n;return del.apply(this,a)};if(dbs)F.databases=function(){return dbs.call(this).then(function(l){return l.filter(function(d){return d.name.indexOf(P)===0}).map(function(d){return{name:d.name.slice(P.length),version:d.version}})})}})();";
const SCOPE_PATH = new URL(self.registration.scope).pathname;
const CTYPES = { html: "text/html; charset=utf-8", js: "text/javascript", json: "application/json", wasm: "application/wasm", css: "text/css", png: "image/png", jpg: "image/jpeg", webp: "image/webp", ogg: "audio/ogg", mp3: "audio/mpeg", wav: "audio/wav", ttf: "font/ttf", gz: "application/gzip" };
const realFetch = self.fetch.bind(self);
self.fetch = async function (input, opts) {
  const req = typeof input === "string" || input instanceof URL ? null : input;
  const url = new URL(req ? req.url : String(input), self.location.href);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE_PATH)) return realFetch(input, opts);
  let rel = decodeURIComponent(url.pathname.slice(SCOPE_PATH.length));
  if (rel === "coi-sw.js") return realFetch(input, opts);
  if (rel === "" || rel.endsWith("/")) rel += "index.html";
  const o = { cache: (opts && opts.cache) || "default", signal: (opts && opts.signal) || (req && req.signal) || undefined };
  const range = (opts && opts.headers && new Headers(opts.headers).get("range")) || (req && req.headers.get("range"));
  if (range) o.headers = { Range: range };
  const path = rel.split("/").map(encodeURIComponent).join("/");
  let res, err;
  for (let i = 0; i < 6; i++) {
    try { res = await realFetch((i % 2 ? CFG.alt : CFG.base) + path, o); if (res.status !== 429 && res.status < 500) break; }
    catch (e) { err = e; res = null; if (o.signal && o.signal.aborted) throw e; }
    await new Promise((r) => setTimeout(r, 600 * (i + 1)));
  }
  if (!res) throw err;
  const ext = (rel.split(".").pop() || "").toLowerCase();
  const h = new Headers();
  for (const k of ["content-length", "content-range", "accept-ranges", "etag", "last-modified"]) { const x = res.headers.get(k); if (x) h.set(k, x); }
  h.set("Content-Type", CTYPES[ext] || "application/octet-stream");
  if (ext === "html" && res.status === 200) {
    let text = await res.text();
    const m = /<head[^>]*>/i.exec(text);
    const tag = "<script>" + SHIM + "</script>";
    text = m ? text.slice(0, m.index + m[0].length) + tag + text.slice(m.index + m[0].length) : tag + text;
    h.delete("content-length");
    return new Response(text, { status: 200, headers: h });
  }
  return new Response(res.status === 404 ? null : res.body, { status: res.status, statusText: res.statusText, headers: h });
};
// ---- the project's own worker ----
// Service worker: cross-origin isolation + offline cache.
//
// 1. Threaded WASM needs SharedArrayBuffer, which the browser only enables when the page is cross-origin isolated
//    (COOP: same-origin + COEP: require-corp). Static hosts (GitHub Pages, Cloudflare Pages, ...) don't send those
//    headers, so every response is re-served with them added.
// 2. When registered as coi-sw.js?v=<build id> (make_site.py stamps it), the game files are cached:
//      index.js / index.wasm / index.data  -> cache "game-<v>", replaced when the build changes
//      assets/...                          -> cache "assets" (APK files; the few the port edits are network-first)
//      the page itself                     -> network first, cached copy when offline
//    so the second visit starts without re-downloading ~100 MB, and the game still opens on flaky Wi-Fi.
//    Without ?v (the local dev server) nothing is cached.
const V = new URL(self.location.href).searchParams.get('v');
const GAME = V ? 'game-' + V : null;
const ASSETS = 'assets';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  if (GAME) for (const k of await caches.keys()) if (k.startsWith('game-') && k !== GAME) await caches.delete(k);
  await self.clients.claim();
})()));

function isolate(r) {
  if (r.status === 0) return r;                 // opaque response: can't rewrite headers, pass through
  const h = new Headers(r.headers);
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Resource-Policy', 'cross-origin');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}
function kindOf(req) {
  if (!GAME || req.method !== 'GET' || req.headers.has('range')) return null;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin || (u.pathname.includes('/__') && !u.pathname.includes('/assets/__'))) return null;
  // build lists and the files the port edits change only with a new build: kept per build like the game files,
  // so a repeat visit reads them from the cache instead of waiting on the network for each
  if (/\/assets\/__[a-z_]+\.json$/.test(u.pathname)) return 'game';
  if (/\/assets\/(text\/texts\.texts|configs\/gameoptions\.json)$/.test(u.pathname)) return 'game';
  if (u.pathname.includes('/assets/')) return 'asset';
  if (/\/index\.(js|wasm|data)$/.test(u.pathname)) return 'game';
  if (req.mode === 'navigate' || /\/(index\.html)?$/.test(u.pathname)) return 'page';
  return null;
}
// One download per file: the page's prefetch and the game's own blocking request often ask for the same asset
// within moments of each other. The second request waits for the first download to land in the cache instead of
// starting another one.
const inflight = new Map();
// Hosts such as GitHub Pages answer "429 Too Many Requests" when a page asks for too much too fast. Then every
// background fetch (read-ahead) pauses for a while, and the game's own requests wait and retry instead of failing.
let pausedUntil = 0;
const BUSY = (st) => st === 429 || st === 503;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function politeFetch(url, opts) {
  let r;
  for (let i = 0; i < 6; i++) {
    const wait = pausedUntil - Date.now();
    if (wait > 0) await sleep(Math.min(wait, 8000));
    r = await fetch(url, Object.assign({ credentials: 'same-origin' }, opts));
    if (!BUSY(r.status)) return r;
    const ra = +(r.headers.get('Retry-After') || 0);
    pausedUntil = Date.now() + Math.max(ra * 1000, 1500 * 2 ** i);
  }
  return r;
}
async function cacheFirst(name, req) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  if (hit) return hit;
  const key = req.url;
  let job = inflight.get(key);
  if (!job) {
    // the response goes into the cache whole; everyone asking (this request too) is then served from the cache
    job = (/\/assets\/__(bundle|blocks)\/[^/]+\/\d+\.bin$/.test(key) ? fetchPart(key) : politeFetch(key))
      .then((r) => r.status === 200 ? c.put(key, isolate(r)) : null);
    inflight.set(key, job);
    job.catch(() => {}).then(() => inflight.delete(key));
  }
  try { await job; const r = await c.match(key); if (r) return r; } catch (e) { /* fall back below */ }
  return isolate(await fetch(req));
}
// Startup bundle parts (make_bundle.py) are stored gzipped (<n>.bin.gz): unpack them here as they stream in.
async function fetchPart(url) {
  if (typeof DecompressionStream !== 'undefined') {
    try {
      const gz = await politeFetch(url + '.gz');
      if (gz.status === 200 && gz.body)
        return new Response(gz.body.pipeThrough(new DecompressionStream('gzip')),
                            { status: 200, headers: { 'Content-Type': 'application/octet-stream' } });
    } catch (e) { /* fall through */ }
  }
  return politeFetch(url);    // no .gz (dev server) or no DecompressionStream: plain part, or a 404 the game handles
}
// Area packs are read in 256 KB pieces (assets/__chunks/<pack>/<n>), one blocking request at a time and nearly
// always in order. When piece n is asked for, fetch the next few pieces too, so the game's next reads come from the
// cache instead of each waiting a full round trip. A missing piece marks the end of that pack.
const AHEAD = 3, packEnd = new Map();
function readAhead(url) {
  const m = /^(.*\/assets\/__chunks\/.+\/)(\d+)$/.exec(url);
  if (!m || Date.now() < pausedUntil) return;
  const base = m[1], n = +m[2], end = packEnd.has(base) ? packEnd.get(base) : Infinity;
  for (let i = n + 1; i <= n + AHEAD && i < end; i++) {
    const u = base + i;
    if (inflight.has(u)) continue;
    caches.open(ASSETS).then((c) => c.match(u).then((hit) => {
      if (hit || inflight.has(u)) return;
      const job = fetch(u, { credentials: 'same-origin' }).then((r) => {
        if (BUSY(r.status)) { pausedUntil = Math.max(pausedUntil, Date.now() + 5000); return null; }
        if (r.status === 404) { packEnd.set(base, Math.min(i, packEnd.has(base) ? packEnd.get(base) : Infinity)); return null; }
        return r.status === 200 ? c.put(u, isolate(r)) : null;
      });
      inflight.set(u, job);
      job.catch(() => {}).then(() => inflight.delete(u));
    })).catch(() => {});
  }
}
// index.wasm / index.data: download the .gz copy make_site.py writes and unpack it as it streams in (~4x less to
// download). Falls back to the plain file if there is no .gz or the browser lacks DecompressionStream.
const TYPES = { wasm: 'application/wasm', data: 'application/octet-stream' };
async function fetchGame(req) {
  const u = new URL(req.url);
  const ext = u.pathname.split('.').pop();
  if (typeof DecompressionStream !== 'undefined' && TYPES[ext]) {
    try {
      const gz = await politeFetch(u.origin + u.pathname + '.gz', { cache: 'no-cache' });
      if (gz.status === 200 && gz.body) {
        const body = gz.body.pipeThrough(new DecompressionStream('gzip'));
        return isolate(new Response(body, { status: 200, headers: { 'Content-Type': TYPES[ext] } }));
      }
    } catch (e) { /* fall through to the plain file */ }
  }
  return isolate(await politeFetch(req.url));
}
async function gameFirst(req) {
  const c = await caches.open(GAME);
  const hit = await c.match(req);
  if (hit) return hit;
  const r = await fetchGame(req);
  if (r.status !== 200) return r;
  const [a, b] = r.body.tee();          // one copy to the page, one into the cache
  const h = r.headers;
  c.put(req, new Response(b, { status: 200, headers: h })).catch(() => {});
  return new Response(a, { status: 200, headers: h });
}
async function networkFirst(req) {
  // The page and the build lists: the network copy when it answers, else the cached copy. A busy host (429) or a
  // server error used to reach the player as an error page even with a good copy cached; now the cached copy
  // wins, and without one the request is retried politely.
  const c = await caches.open(GAME);
  let r = null;
  // School Wi-Fi can take seconds to answer: with a cached copy in hand, wait at most 2.5 s for the network, then
  // start from the cached page (the network copy still lands in the cache for next time).
  const cached = await c.match(req, { ignoreSearch: true });
  const net = fetch(req).then((x) => {
    if (x && x.status === 200) { const y = isolate(x); c.put(req, y.clone()).catch(() => {}); return y; }
    return x;
  });
  if (cached) {
    const first = await Promise.race([net.catch(() => null), sleep(2500).then(() => 'slow')]);
    if (first === 'slow' || !first || first.status !== 200) { net.catch(() => {}); return cached; }
    return first;
  }
  try { r = await net; } catch (err) { r = null; }
  if (r && r.status === 200) return r;
  const hit = await c.match(req, { ignoreSearch: true });
  if (hit) return hit;
  if (r && !BUSY(r.status) && r.status < 500) return isolate(r);       // a real 404 etc.
  r = isolate(await politeFetch(req.url));
  if (r.status === 200) c.put(req, r.clone()).catch(() => {});
  return r;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  const kind = kindOf(req);
  if (kind === 'asset') { readAhead(req.url); return e.respondWith(cacheFirst(ASSETS, req).catch(() => fetch(req))); }
  if (kind === 'game') return e.respondWith(gameFirst(req).catch(() => fetch(req)));
  if (kind === 'page') return e.respondWith(networkFirst(req).catch(() => fetch(req)));
  e.respondWith(fetch(req).then(isolate).catch(() => fetch(req)));
});
