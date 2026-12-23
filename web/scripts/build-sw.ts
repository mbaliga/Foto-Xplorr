/**
 * Writes dist/sw.js: the app is kept for offline use on the first visit, the large decoders a little later, and photos
 * shared to Fotoz from other apps are received. From Fylz's web viewer (mbaliga/Fyl-Manager, viewer/scripts/build-sw.ts,
 * Apache-2.0, same owner); changed to hold back the large files.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const dist = join(import.meta.dirname, "..", "dist"), files: string[] = [];
(function walk(d: string) { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (n !== "sw.js" && !n.endsWith(".map")) files.push(relative(dist, p).split("\\").join("/")); } })(dist);
files.sort();
const h = createHash("sha256");
for (const f of files) { h.update(f); h.update(readFileSync(join(dist, f))); }
const large = files.filter((f) => statSync(join(dist, f)).size > 400_000), core = files.filter((f) => !large.includes(f));

writeFileSync(join(dist, "sw.js"), `/* written by scripts/build-sw.ts */
const CACHE = "fotoz-${h.digest("hex").slice(0, 12)}", SHARED = "fotoz-shared";
const CORE = ${JSON.stringify(["./", ...core])};
const LARGE = ${JSON.stringify(large)};
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith("fotoz-") && x !== CACHE && x !== SHARED).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("message", (e) => {
  if (e.data === "fetch the rest") e.waitUntil(caches.open(CACHE).then(async (c) => { for (const u of LARGE) if (!(await c.match(u))) await c.add(u).catch(() => {}); }));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, url = new URL(r.url);
  if (url.origin !== location.origin) return;
  if (r.method === "POST" && url.pathname.endsWith("/share-target")) {
    e.respondWith((async () => {
      const form = await r.formData(), c = await caches.open(SHARED);
      for (const k of await c.keys()) await c.delete(k);
      let n = 0;
      for (const f of form.getAll("file")) if (typeof f !== "string") await c.put("./shared/" + n++ + "?name=" + encodeURIComponent(f.name), new Response(f, { headers: { "content-type": f.type || "application/octet-stream" } }));
      return Response.redirect("./?shared=" + n, 303);
    })());
    return;
  }
  if (r.method !== "GET") return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = await c.match(r, { ignoreSearch: r.mode === "navigate", ignoreVary: true });
    if (hit) return hit;
    if (r.mode === "navigate") { const page = await c.match("./"); if (page) return page; }
    const got = await fetch(r);
    if (got.ok && LARGE.some((u) => url.pathname.endsWith("/" + u))) void c.put(r, got.clone());
    return got;
  })());
});
`);
console.log(`sw.js: ${core.length} files at once, ${large.length} large ones later (${large.join(", ")})`);
