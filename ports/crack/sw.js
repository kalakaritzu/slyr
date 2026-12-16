// Serves this game's files from where its GitHub project publishes them, so the game runs on this site instead of sending you elsewhere.
const CFG = {"base": "https://raw.githubusercontent.com/nawsif/crack-web/c0d3098faa75ba9302c9310645f1d9b45b8f4246/", "start": "", "rewrite": null, "isolate": false, "patches": [{"file": "index.html", "find": "function startSplitBuild() {", "replace": "function startSplitBuild() { return Promise.resolve();"}], "overrides": null, "lfs": null, "parts": null, "gzpatch": null, "zip": null, "root": null, "alt": "https://crack.zaddy.space/", "id": "crack"};
const BASE = CFG.base;
const SHIM = "(function(){var P=" + JSON.stringify(CFG.id + ":") + ";var F=IDBFactory.prototype,op=F.open,del=F.deleteDatabase,dbs=F.databases;F.open=function(n){var a=[].slice.call(arguments);a[0]=P+n;return op.apply(this,a)};F.deleteDatabase=function(n){var a=[].slice.call(arguments);a[0]=P+n;return del.apply(this,a)};if(dbs)F.databases=function(){return dbs.call(this).then(function(l){return l.filter(function(d){return d.name.indexOf(P)===0}).map(function(d){return{name:d.name.slice(P.length),version:d.version}})})}})();";

const TYPES = { html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", wasm: "application/wasm", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", ico: "image/x-icon", mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", mp4: "video/mp4", webm: "video/webm", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", txt: "text/plain; charset=utf-8", xml: "application/xml", map: "application/json", webmanifest: "application/manifest+json" };
const SCOPE = self.registration.scope, SCOPE_PATH = new URL(SCOPE).pathname;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// ---- the project's own part joiner (its big files are stored as 20 MB pieces), reading the pieces from where the project publishes them ----
importScripts("./parts-manifest.js");
const CRACK_BYTES = 20000000;
async function crackPart(path) {
  let last;
  for (let attempt = 0; attempt < 6; attempt++) {
    const url = (CFG.alt && attempt % 2 === 1 ? CFG.alt : BASE) + path;
    try { const r = await fetch(url); if (!r.ok) throw new Error("HTTP " + r.status + " " + path); return new Uint8Array(await r.arrayBuffer()); }
    catch (e) { last = e; await new Promise((res) => setTimeout(res, 500 * (attempt + 1))); }
  }
  throw last;
}
self.addEventListener("fetch", (event) => {
  const request = event.request, url = new URL(request.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(SCOPE_PATH) || (request.method !== "GET" && request.method !== "HEAD")) return;
  const rel = decodeURIComponent(url.pathname.slice(SCOPE_PATH.length));
  if (!Object.hasOwn(self.CRACK_PARTS, rel)) return;
  event.stopImmediatePropagation();
  const a = self.CRACK_PARTS[rel];
  const startup = rel === "Build/WebBuild.data" || rel === "Build/WebBuild.wasm";
  const client = startup && request.method === "GET" && !request.headers.has("Range") && event.clientId ? self.clients.get(event.clientId) : null;
  event.respondWith((async () => {
    const m = /^bytes=(\d*)-(\d*)$/i.exec((request.headers.get("Range") || "").trim());
    let start = 0, end = a.size - 1, partial = false;
    if (m && (m[1] || m[2])) { start = m[1] ? +m[1] : Math.max(0, a.size - +m[2]); end = m[1] && m[2] ? Math.min(a.size - 1, +m[2]) : a.size - 1; partial = true; }
    const headers = new Headers({ "Content-Type": a.type, "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes" });
    if (partial) headers.set("Content-Range", "bytes " + start + "-" + end + "/" + a.size);
    if (request.method === "HEAD") return new Response(null, { status: partial ? 206 : 200, headers });
    let index = Math.floor(start / CRACK_BYTES), loaded = 0;
    const last = Math.floor(end / CRACK_BYTES);
    const total = client ? self.CRACK_PARTS["Build/WebBuild.data"].size + self.CRACK_PARTS["Build/WebBuild.wasm"].size : 0;
    const report = () => { if (client) client.then((c) => c && c.postMessage({ type: "crack-load-bytes", asset: rel, loaded, size: a.size, total })).catch(() => {}); };
    report();
    const body = new ReadableStream({
      async pull(c) {
        try {
          const at = index * CRACK_BYTES, chunk = await crackPart(a.parts[index++]);
          const piece = chunk.subarray(Math.max(0, start - at), Math.min(chunk.byteLength, end - at + 1));
          c.enqueue(piece); loaded += piece.byteLength; report();
          if (index > last) c.close();
        } catch (e) { c.error(e); }
      }
    });
    return new Response(body, { status: partial ? 206 : 200, headers });
  })());
});
self.addEventListener("fetch", (e) => {
  const req = e.request, u = new URL(req.url);
  if (u.origin !== location.origin) return;
  const root = CFG.root && CFG.root.find((p) => u.pathname.startsWith(p));   /* paths the game asks for from the site's top folder: found in its own folder instead */
  if (!root && !u.pathname.startsWith(SCOPE_PATH)) return;
  let rel = decodeURIComponent(root ? u.pathname.slice(1) : u.pathname.slice(SCOPE_PATH.length));
  rel = rel.split("/").filter((x, i, arr) => x !== "" || i === arr.length - 1).join("/");
  if (rel === "sw.js") return;
  if (rel === "" && CFG.start) { e.respondWith(Response.redirect(SCOPE + CFG.start, 302)); return; }
  if (rel === "" || rel.endsWith("/")) rel += "index.html";
  e.respondWith(serve(req, rel));
});
const VIDEOS = new Map();
async function serve(req, rel) {
  if (CFG.zip) return zipServe(rel);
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
      const src = CFG.alt && attempt % 2 === 1 ? CFG.alt + rel.split("/").map(encodeURIComponent).join("/") : url;   /* a second copy of the game, tried when the first host cannot be reached */
      res = await fetch(src, range ? { headers: { Range: range } } : undefined); srcUrl = src;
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

/* a game published as one .zip: read its file list from the end of the zip, then pull each file out with a ranged download */
let ZIPIDX = null;
const zipUrl = () => new URL(CFG.zip, location.origin).href;
async function zget(a, b) {
  for (let t = 0; ; t++) {
    try { const r = await fetch(zipUrl(), { headers: { Range: "bytes=" + a + "-" + b } }); if (r.status === 206 || (r.status === 200 && a === 0)) return r; throw new Error("HTTP " + r.status); }
    catch (e) { if (t >= 4) throw e; await new Promise((r) => setTimeout(r, 500 * (t + 1))); }
  }
}
function zipIndex() {
  return ZIPIDX || (ZIPIDX = (async () => {
    const probe = await zget(0, 0), cr = /\/(\d+)/.exec(probe.headers.get("content-range") || ""); try { probe.body.cancel(); } catch (e) {}
    if (!cr) throw new Error("zip size unknown");
    const size = +cr[1], from = Math.max(0, size - 262144), tail = new Uint8Array(await (await zget(from, size - 1)).arrayBuffer()), tv = new DataView(tail.buffer);
    let e = tail.length - 22; while (e >= 0 && tv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error("no zip directory");
    const count = tv.getUint16(e + 10, true), cdSize = tv.getUint32(e + 12, true), cdOff = tv.getUint32(e + 16, true);
    const cd = cdOff >= from ? tail.subarray(cdOff - from, cdOff - from + cdSize) : new Uint8Array(await (await zget(cdOff, cdOff + cdSize - 1)).arrayBuffer());
    const dv = new DataView(cd.buffer, cd.byteOffset, cd.byteLength), dec = new TextDecoder(), map = new Map();
    let p = 0;
    for (let i = 0; i < count && p + 46 <= cd.length; i++) {
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      const name = dec.decode(cd.subarray(p + 46, p + 46 + nl));
      if (!name.endsWith("/")) map.set(name, { m: dv.getUint16(p + 10, true), cs: dv.getUint32(p + 20, true), us: dv.getUint32(p + 24, true), off: dv.getUint32(p + 42, true), nl });
      p += 46 + nl + el + cl;
    }
    return { map, size };
  })().catch((err) => { ZIPIDX = null; throw err; }));
}
async function zipServe(rel) {
  let idx; try { idx = await zipIndex(); } catch (err) { return new Response("Could not open the game: " + err.message, { status: 502 }); }
  const e = idx.map.get(rel);
  if (!e) return new Response("Not found", { status: 404 });
  const open = async () => {
    const r = await zget(e.off, Math.min(idx.size - 1, e.off + 30 + e.nl + 400 + e.cs - 1)), rd = r.body.getReader();
    let head = new Uint8Array(0), skipTo = -1, pos = 0, left = e.cs;
    const body = new ReadableStream({
      async pull(c) {
        for (;;) {
          if (skipTo >= 0 && left <= 0) { c.close(); try { rd.cancel(); } catch (x) {} return; }
          const { done, value } = await rd.read();
          if (done) { if (left > 0) c.error(new Error("zip cut short")); else c.close(); return; }
          let v = value;
          if (skipTo < 0) {                       /* the file's own small header comes first: find out how long it is */
            const m = new Uint8Array(head.length + v.length); m.set(head); m.set(v, head.length); head = m;
            if (head.length < 30) continue;
            const hv = new DataView(head.buffer); skipTo = 30 + hv.getUint16(26, true) + hv.getUint16(28, true);
            v = head; pos = 0;
          }
          if (pos < skipTo) { const d = Math.min(skipTo - pos, v.length); v = v.subarray(d); pos += d; }
          if (v.length > left) v = v.subarray(0, left);
          left -= v.length;
          if (v.length) { c.enqueue(v); return; }
        }
      },
      cancel() { try { rd.cancel(); } catch (x) {} }
    });
    return e.m === 8 ? body.pipeThrough(new DecompressionStream("deflate-raw")) : body;
  };
  const h = new Headers({ "Content-Type": TYPES[(rel.split(".").pop() || "").toLowerCase()] || "application/octet-stream", "Content-Length": String(e.us) });
  if (CFG.isolate) { h.set("Cross-Origin-Embedder-Policy", CFG.isolate === "credentialless" ? "credentialless" : "require-corp"); h.set("Cross-Origin-Opener-Policy", "same-origin"); }
  if (e.us > 64 * 1048576) return new Response(await open(), { status: 200, headers: h });
  let buf = null;
  for (let t = 0; t < 4 && !buf; t++) { try { buf = await new Response(await open()).arrayBuffer(); } catch (err) { if (t === 3) return new Response("Could not load " + rel, { status: 502 }); await new Promise((r) => setTimeout(r, 500 * (t + 1))); } }
  const res = new Response(buf, { status: 200, headers: h });
  return wants(rel) ? rewritten(res, rel) : res;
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
          try { const r = await fetch((CFG.alt && attempt % 2 === 1 ? CFG.alt : BASE) + rel.split("/").map(encodeURIComponent).join("/") + ".part" + i); if (!r.ok) throw new Error(String(r.status)); bytes = new Uint8Array(await r.arrayBuffer()); }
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
