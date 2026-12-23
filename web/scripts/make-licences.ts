/** Writes public/licences.txt from the packages actually installed, so the page can always show them. */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, ".."), mod = (p: string) => join(root, "node_modules", p);
const text = (p: string) => { const f = readdirSync(mod(p)).find((n) => /^licen[cs]e/i.test(n)); return f ? readFileSync(join(mod(p), f), "utf8").trim() : ""; };
const version = (p: string) => (JSON.parse(readFileSync(mod(`${p}/package.json`), "utf8")) as { version: string }).version;
const MIT = (who: string) => `MIT License\n\nCopyright (c) ${who}\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
const parts = [
  `FOTOZ ONLINE\n\nFotoz is by Madhav Baliga (https://asystemofcells.com), under the PolyForm Noncommercial License 1.0.0:\nhttps://polyformproject.org/licenses/noncommercial/1.0.0\n\nIt uses the following. Each keeps its own licence.`,
  `PREACT ${version("preact")}\nhttps://preactjs.com\n\n${text("preact")}`,
  `EXIFR ${version("exifr")}\nhttps://github.com/MikeKovarik/exifr\n\n${text("exifr") || MIT("Mike Kovařík")}`,
  `LIBHEIF-JS ${version("libheif-js")}, which contains libheif and libde265 compiled to WebAssembly\nhttps://github.com/catdad-experiments/libheif-js and https://github.com/strukturag/libheif\n\nUsed unchanged from npm, in a file of its own that is loaded only when a HEIC photo is opened in a browser that can't show it. That file (assets/wasm-bundle-*.js) can be replaced with another build of the library. Its source is at the addresses above.\n\n${text("libheif-js")}`,
  `HYLE GROTESK CLASSIC\nBy A System of Cells, built on Space Grotesk (The Space Grotesk Project Authors) with letterforms from Archivo (The Archivo Project Authors). SIL Open Font License, Version 1.1:\nhttps://openfontlicense.org`,
  `Parts of the RAW preview finder and the offline script come from Fylz's web viewer (https://github.com/mbaliga/Fyl-Manager), by the same author, under the Apache License 2.0:\nhttps://www.apache.org/licenses/LICENSE-2.0`,
];
writeFileSync(join(root, "public/licences.txt"), parts.join(`\n\n\n${"-".repeat(72)}\n\n\n`) + "\n");
console.log("licences.txt written");
