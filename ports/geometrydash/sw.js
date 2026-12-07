// Serves this game's files from where its GitHub project publishes them, so the game runs on this site instead of sending you elsewhere.
const CFG = {"base": "https://raw.githubusercontent.com/web-ports/geometry-dash/8166f9fc671c81fc38c51b3e211523d61a82d37f/", "start": "", "rewrite": null, "isolate": true, "patches": [{"file": "index.html", "find": "const GD_SERVER = [\"http://127.0.0.1:8120/\"];", "replace": "const GD_SERVER = [\"./noserver/\"];"}, {"file": "index.html", "find": "files = list('files', GD_FILES);", "replace": "files = [];"}], "overrides": null, "lfs": null, "parts": null, "gzpatch": null, "id": "geometrydash"};
const BASE = CFG.base;
const SHIM = "(function(){var P=" + JSON.stringify(CFG.id + ":") + ";var F=IDBFactory.prototype,op=F.open,del=F.deleteDatabase,dbs=F.databases;F.open=function(n){var a=[].slice.call(arguments);a[0]=P+n;return op.apply(this,a)};F.deleteDatabase=function(n){var a=[].slice.call(arguments);a[0]=P+n;return del.apply(this,a)};if(dbs)F.databases=function(){return dbs.call(this).then(function(l){return l.filter(function(d){return d.name.indexOf(P)===0}).map(function(d){return{name:d.name.slice(P.length),version:d.version}})})}})();";

const TYPES = { html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", wasm: "application/wasm", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", ico: "image/x-icon", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", mp4: "video/mp4", webm: "video/webm", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", txt: "text/plain; charset=utf-8", xml: "application/xml", map: "application/json", webmanifest: "application/manifest+json" };
const SCOPE = self.registration.scope, SCOPE_PATH = new URL(SCOPE).pathname;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// ---- more mods: the port's engine was compiled with these, so they only need to be in the game's file list. The packages come from
// ---- Geode's own server (through this site's relay, as that server does not let other sites read it) and are checked against the engine's hashes.
const MODS = {"cvolton.level-id-api": {"version": "2.1.0", "sha256": "318ef7a4cd2b8edcf11d8679b0f99ebc1587e24d3b3cce6a46bcf5ef198184e3", "size": 642663}, "dankmeme.argon": {"version": "2.0.0-beta.1", "sha256": "9de63b973d552846ae4d96c40a45ce46126a25706a5adc96e04bc165c3dea1b0", "size": 1560419}, "dankmeme.async-load-api": {"version": "1.0.0", "sha256": "a43ee883607e30f354eaad452fe7cfb69ee147665fad99b74bb4e41e6c02d976", "size": 2053896}, "dankmeme.globed2": {"version": "2.3.0", "sha256": "26955652c10ded1f0f689452bc8e008c78c38e4b89d8d80b3d1fe346d948d503", "size": 24509108}, "fleym.nongd": {"version": "3.9.0", "sha256": "9716ba5ec762666f8a3ee14167645e3b2d3626fdb35ac467a14d3eade7eed6ff", "size": 1732434}, "eclipse.eclipse-menu": {"version": "1.10.1", "sha256": "e73f0e4f23816abff392f6fb3fd58cbc7731420c0c7b71f2a239868d370dd406", "size": 10045062}, "hiimjustin000.demons_in_between": {"version": "1.7.5", "sha256": "269016f39cff9f16585de5724490918c39dd07268f774443393530fb8051f191", "size": 11264450}};
const modData = new Map();
const modURL = (id) => location.origin + "/p/https/api.geode-sdk.org/v1/mods/" + id + "/versions/" + MODS[id].version + "/download";
async function modBytes(id) {
  if (!modData.has(id)) modData.set(id, (async () => {
    let cache = null; try { cache = await caches.open("gdmods"); } catch (e) {}
    const key = SCOPE + "modcache/" + id + "-" + MODS[id].version;
    let res = cache && await cache.match(key);
    if (!res) { res = await fetch(modURL(id)); if (!res.ok) throw new Error("mod " + id + " " + res.status); }
    const bytes = await res.arrayBuffer();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
    if (hash !== MODS[id].sha256) throw new Error("mod " + id + " does not match");
    if (cache) { try { await cache.put(key, new Response(bytes)); } catch (e) {} }
    return bytes;
  })().catch((e) => { modData.delete(id); throw e; }));
  return modData.get(id);
}
async function manifestWithMods() {
  const res = await fetch(BASE + "manifest.json");
  if (!res.ok) return new Response("Could not load manifest.json", { status: 502 });
  const m = await res.json();
  /* where the relay is not available (a plain static mirror), leave the list as it is: the game still runs */
  const ok = await fetch(modURL("cvolton.level-id-api"), { headers: { Range: "bytes=0-0" } }).then((r) => r.status === 206 || r.status === 200, () => false);
  if (ok) for (const id in MODS) {
    const name = "geode\\mods\\" + id + ".geode";
    m.files[name] = MODS[id].size; m.vers[name] = 1796577400; m.names[name] = name;
  }
  return new Response(JSON.stringify(m), { headers: { "Content-Type": "application/json", "Cross-Origin-Embedder-Policy": "require-corp", "Cross-Origin-Resource-Policy": "same-origin" } });
}
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(SCOPE_PATH)) return;
  const rel = url.pathname.slice(SCOPE_PATH.length);
  if (rel === "manifest.json") { event.stopImmediatePropagation(); event.respondWith(manifestWithMods()); return; }
  const hit = /^game\/geode\/mods\/(.+)\.geode\.(\d+)$/.exec(rel);
  if (!hit || !MODS[hit[1]]) return;
  event.stopImmediatePropagation();
  event.respondWith(modBytes(hit[1]).then(
    (b) => new Response(b.slice(+hit[2] * 1048576, (+hit[2] + 1) * 1048576), { headers: { "Content-Type": "application/octet-stream", "Cross-Origin-Resource-Policy": "same-origin" } }),
    (e) => new Response(String(e), { status: 502 })));
});
self.addEventListener("fetch", (e) => {
  const req = e.request, u = new URL(req.url);
  if (u.origin !== location.origin || !u.pathname.startsWith(SCOPE_PATH)) return;
  let rel = decodeURIComponent(u.pathname.slice(SCOPE_PATH.length));
  rel = rel.split("/").filter((x, i, arr) => x !== "" || i === arr.length - 1).join("/");
  if (rel === "sw.js") return;
  if (rel === "" && CFG.start) { e.respondWith(Response.redirect(SCOPE + CFG.start, 302)); return; }
  if (rel === "" || rel.endsWith("/")) rel += "index.html";
  e.respondWith(serve(req, rel));
});
const VIDEOS = new Map();
async function serve(req, rel) {
  const url = (CFG.overrides && CFG.overrides[rel]) || (BASE + rel.split("/").map(encodeURIComponent).join("/"));
  const range = req.headers.get("range");
  if (CFG.parts && CFG.parts[rel] && !range) return joined(rel);
  if (CFG.gzpatch && CFG.gzpatch[rel] && !range) return gzpatched(rel, url);
  if (range && /\.(webm|mp4)$/i.test(rel)) {            /* GitHub hides Content-Range from other sites, so a video asked for in pieces never plays: fetch it whole (once) and cut the piece here */
    let data = VIDEOS.get(url);
    if (!data) {
      let whole = await fetch(url);
      if (whole.ok && CFG.lfs && +whole.headers.get("content-length") < 200) { const t = await whole.clone().text(); if (t.startsWith("version https://git-lfs")) whole = await fetch(CFG.lfs + rel.split("/").map(encodeURIComponent).join("/")); }
      if (whole.ok) { data = await whole.arrayBuffer(); VIDEOS.set(url, data); if (VIDEOS.size > 4) VIDEOS.delete(VIDEOS.keys().next().value); }
    }
    if (data) {
      const m = /bytes=(\d*)-(\d*)/.exec(range) || [], from = m[1] ? +m[1] : 0, to = Math.min(m[2] ? +m[2] : data.byteLength - 1, data.byteLength - 1);
      return new Response(data.slice(from, to + 1), { status: 206, headers: { "Content-Type": TYPES[rel.split(".").pop().toLowerCase()] || "video/mp4", "Content-Range": "bytes " + from + "-" + to + "/" + data.byteLength, "Content-Length": String(to - from + 1), "Accept-Ranges": "bytes" } });
    }
  }
  let cache = null;
  try { cache = await caches.open("proxy3-" + SCOPE_PATH); } catch (e) {}
  if (cache && !range) { const hit = await cache.match(url); if (hit) return wants(rel) ? rewritten(hit, rel) : finish(hit, rel, true); }
  let res, len = 0, buf = null;
  let srcUrl = url;
  for (let attempt = 0; attempt < 5; attempt++) {              /* a dropped connection is retried, and files under 64 MB are read in full before they are handed over, so a reset halfway never reaches the game */
    try {
      res = await fetch(url, range ? { headers: { Range: range } } : undefined);
      len = +res.headers.get("content-length") || 0;
      if (!res.ok && res.status !== 206) { if (res.status === 404 || attempt === 4) break; await new Promise((r) => setTimeout(r, 400 * (attempt + 1))); continue; }
      if (len && len < 64 * 1048576) buf = await res.arrayBuffer();
      break;
    } catch (err) { res = null; buf = null; if (attempt === 4) return new Response("Could not load " + rel, { status: 502 }); await new Promise((r) => setTimeout(r, 500 * (attempt + 1))); }
  }
  if (!res) return new Response("Could not load " + rel, { status: 502 });
  if (CFG.lfs && buf && buf.byteLength < 200 && new TextDecoder().decode(buf).startsWith("version https://git-lfs")) {   /* a Git LFS pointer: the real file lives on GitHub's media host */
    try { srcUrl = CFG.lfs + rel.split("/").map(encodeURIComponent).join("/"); res = await fetch(srcUrl, range ? { headers: { Range: range } } : undefined); len = +res.headers.get("content-length") || 0; buf = null; } catch (e) { return new Response("Could not load " + rel, { status: 502 }); }
  }
  if (buf) { const hh = new Headers(res.headers); hh.set("content-length", String(buf.byteLength)); res = new Response(buf, { status: res.status, headers: hh }); }   /* the real length: the host's may be that of the compressed copy */
  if (cache && !range && res.status === 200 && len && len < 6 * 1048576) { try { await cache.put(url, res.clone()); } catch (e) {} }
  if (!range && res.status === 200 && !buf && len >= 64 * 1048576 && res.body) res = resumable(res, srcUrl);
  if (res.status === 200 && wants(rel) && len < 8 * 1048576) return rewritten(res, rel);
  return finish(res, rel, false);
}
/* a big file the project stored as numbered pieces (name.part1 ... name.partN): hand it over as one */
function joined(rel) {
  const n = CFG.parts[rel], { readable, writable } = new TransformStream();
  (async () => {
    const w = writable.getWriter();
    try {
      for (let i = 1; i <= n; i++) {
        let bytes = null;
        for (let attempt = 0; attempt < 5 && !bytes; attempt++) {
          try { const r = await fetch(BASE + rel.split("/").map(encodeURIComponent).join("/") + ".part" + i); if (!r.ok) throw new Error(String(r.status)); bytes = new Uint8Array(await r.arrayBuffer()); }
          catch (e) { if (attempt === 4) throw e; await new Promise((r) => setTimeout(r, 500 * (attempt + 1))); }
        }
        await w.write(bytes);
      }
      await w.close();
    } catch (e) { try { await w.abort(e); } catch (_) {} }
  })();
  const h = new Headers({ "Content-Type": "application/octet-stream" });
  if (CFG.isolate) { h.set("Cross-Origin-Embedder-Policy", "require-corp"); h.set("Cross-Origin-Opener-Policy", "same-origin"); }
  return new Response(readable, { status: 200, headers: h });
}
/* a big download that drops halfway carries on from where it stopped, instead of failing the game's load */
function resumable(res, url) {
  let reader = res.body.getReader(), off = 0, tries = 0;
  const stream = new ReadableStream({
    async pull(c) {
      for (;;) {
        try { const { done, value } = await reader.read(); if (done) { c.close(); return; } off += value.length; c.enqueue(value); return; }
        catch (e) {
          if (++tries > 10) { c.error(e); return; }
          await new Promise((r) => setTimeout(r, 700 * tries));
          try { const r = await fetch(url, { headers: { Range: "bytes=" + off + "-" } }); if (r.status !== 206) { c.error(e); return; } reader = r.body.getReader(); } catch (e2) {}
        }
      }
    },
    cancel() { try { reader.cancel(); } catch (e) {} }
  });
  return new Response(stream, { status: 200, headers: res.headers });
}
/* a gzip-compressed script that has to be changed: unpack and edit the text */
async function gzpatched(rel, url) {
  const r = await fetch(url);
  if (!r.ok) return new Response("Could not load " + rel, { status: 502 });
  let text = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).text();
  for (const p of CFG.gzpatch[rel]) text = text.split(p.find).join(p.replace);
  const out = new TextEncoder().encode(text);   /* handed over unpacked: the page's loader reads a script that is not compressed as it is */
  const h = new Headers({ "Content-Type": "text/javascript", "Content-Length": String(out.byteLength) });
  if (CFG.isolate) { h.set("Cross-Origin-Embedder-Policy", "require-corp"); h.set("Cross-Origin-Opener-Policy", "same-origin"); }
  return new Response(out, { status: 200, headers: h });
}
const wants = (rel) => (CFG.rewrite && TEXT.test(rel)) || (CFG.patches || []).some((p) => p.file === rel) || /\.html?$/i.test(rel);
const TEXT = /\.(html?|js|mjs|css|json|webmanifest)$/i;
async function rewritten(res, rel) {
  let text = await res.text();
  if (CFG.rewrite) text = text.split(CFG.rewrite[0]).join(SCOPE_PATH);
  for (const p of (CFG.patches || [])) if (p.file === rel) text = text.split(p.find).join(p.replace);
  if (/\.html?$/i.test(rel)) {
    const tag = "<script>" + SHIM + "</script>";
    const hm = /<head[^>]*>/i.exec(text);
    if (hm) text = text.slice(0, hm.index + hm[0].length) + tag + text.slice(hm.index + hm[0].length);
    else { const tm = /<html[^>]*>/i.exec(text); text = tm ? text.slice(0, tm.index + tm[0].length) + tag + text.slice(tm.index + tm[0].length) : tag + text; }
  }
  const h = new Headers(); h.set("Content-Type", TYPES[rel.split(".").pop().toLowerCase()] || "text/plain");
  if (CFG.isolate) { h.set("Cross-Origin-Embedder-Policy", CFG.isolate === "credentialless" ? "credentialless" : "require-corp"); h.set("Cross-Origin-Opener-Policy", "same-origin"); }
  return new Response(text, { status: 200, headers: h });
}
function finish(res, rel, _) {
  const h = new Headers();
  const ext = (rel.split("?")[0].split(".").pop() || "").toLowerCase();
  h.set("Content-Type", TYPES[ext] || "application/octet-stream");
  for (const k of ["content-length", "content-range", "accept-ranges", "etag"]) { const v = res.headers.get(k); if (v) h.set(k, v); }
  if (!h.has("accept-ranges")) h.set("Accept-Ranges", "bytes");
  if (CFG.isolate) { h.set("Cross-Origin-Embedder-Policy", CFG.isolate === "credentialless" ? "credentialless" : "require-corp"); h.set("Cross-Origin-Opener-Policy", "same-origin"); }
  return new Response(res.status === 404 ? "Not found" : res.body, { status: res.status, headers: h });
}
