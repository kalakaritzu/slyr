// Serves this game's files from where its GitHub project publishes them, so the game runs on this site instead of sending you elsewhere.
const CFG = {"base": "https://raw.githubusercontent.com/phaymq/chuchel-webport/70327c7fe08851dc683e5f45ae7714711fb43639/", "start": "", "rewrite": null, "isolate": false, "patches": null, "overrides": null, "lfs": null, "parts": null, "gzpatch": null, "id": "chuchel"};
const BASE = CFG.base;
const SHIM = "(function(){var P=" + JSON.stringify(CFG.id + ":") + ";var F=IDBFactory.prototype,op=F.open,del=F.deleteDatabase,dbs=F.databases;F.open=function(n){var a=[].slice.call(arguments);a[0]=P+n;return op.apply(this,a)};F.deleteDatabase=function(n){var a=[].slice.call(arguments);a[0]=P+n;return del.apply(this,a)};if(dbs)F.databases=function(){return dbs.call(this).then(function(l){return l.filter(function(d){return d.name.indexOf(P)===0}).map(function(d){return{name:d.name.slice(P.length),version:d.version}})})}})();";

const TYPES = { html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", wasm: "application/wasm", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", ico: "image/x-icon", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", mp4: "video/mp4", webm: "video/webm", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", txt: "text/plain; charset=utf-8", xml: "application/xml", map: "application/json", webmanifest: "application/manifest+json" };
const SCOPE = self.registration.scope, SCOPE_PATH = new URL(SCOPE).pathname;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// ---- the project's own part joiner (its files are stored as 20 MB pieces), reading the pieces from where the project publishes them ----
importScripts("./parts-manifest.js");
const PARTS = self.CHUCHEL_PARTS;
self.addEventListener("message", (event) => { if (event.data && event.data.type === "build-version" && event.ports[0]) event.ports[0].postMessage(PARTS.build); });
async function notify(data) { for (const client of await self.clients.matchAll()) client.postMessage(data); }
async function readPart(part) {
  const url = BASE + part.url;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw Error("Download failed (" + response.status + "): " + part.url);
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength === part.size) return bytes;
    } catch (e) { if (attempt === 3) throw e; }
    await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
  }
  throw Error("Size mismatch: " + part.url);
}
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin || event.request.method !== "GET" || !url.pathname.startsWith(SCOPE_PATH)) return;
  const name = decodeURIComponent(url.pathname.slice(SCOPE_PATH.length)), asset = PARTS.assets[name];
  if (!asset) return;
  event.stopImmediatePropagation();
  event.respondWith((async () => {
    let index = 0, loaded = 0;
    const stream = new ReadableStream({ async pull(controller) {
      try {
        if (index === asset.parts.length) { controller.close(); return; }
        const bytes = await readPart(asset.parts[index++]); loaded += bytes.byteLength;
        controller.enqueue(bytes);
        await notify({ type: "asset-progress", name, loaded, total: asset.size });
      } catch (error) { await notify({ type: "asset-error", message: error.message }); controller.error(error); }
    } });
    return new Response(stream, { headers: { "Content-Type": "application/octet-stream", "Content-Length": String(asset.size) } });
  })());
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
