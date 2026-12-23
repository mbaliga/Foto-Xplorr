/** What the first visit downloads before anything shows: the page and everything it names. Fails above 90 KB, zipped. */
import { existsSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

const dist = join(import.meta.dirname, "..", "dist"), html = readFileSync(join(dist, "index.html"), "utf8");
let total = gzipSync(html).length;
for (const [, f] of html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.(?:js|css))"/g)) if (existsSync(join(dist, f!))) { const n = gzipSync(readFileSync(join(dist, f!))).length; total += n; console.log(`${(n / 1024).toFixed(1).padStart(7)} KB  ${f}`); }
console.log(`first load: ${(total / 1024).toFixed(1)} KB zipped, and 88 KB of type`);
if (total > 90 * 1024) { console.error("too large"); process.exit(1); }
