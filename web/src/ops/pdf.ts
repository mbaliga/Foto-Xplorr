/** One PDF from JPEG pictures, a page each. The JPEG bytes go in as they are, so nothing is lost or re-encoded here. */
export interface Page { jpeg: Uint8Array | Blob; w: number; h: number }
export type Paper = "photo" | "a4" | "letter";
const PAPER: Record<Exclude<Paper, "photo">, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };

export function makePdf(pages: Page[], o: { paper: Paper; margin?: number; title?: string }): Blob {
  const parts: BlobPart[] = [];
  const offsets: number[] = [];
  let at = 0;
  const enc = new TextEncoder();
  const put = (x: string | Uint8Array | Blob) => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b as BlobPart); at += b instanceof Blob ? b.size : b.length; };
  const object = (n: number, body: () => void) => { offsets[n] = at; put(`${n} 0 obj\n`); body(); put("\nendobj\n"); };
  put("%PDF-1.4\n%");
  put(new Uint8Array([0xe2, 0xe3, 0xcf, 0xd3, 10]));
  const kid = (i: number) => 4 + i * 3;
  object(1, () => put("<< /Type /Catalog /Pages 2 0 R >>"));
  object(2, () => put(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${kid(i)} 0 R`).join(" ")}] >>`));
  object(3, () => put(`<< /Producer (Fotoz) /Title ${utf16(o.title ?? "Photos")} >>`));
  pages.forEach((p, i) => {
    const n = kid(i);
    let W: number, H: number, w: number, h: number;
    const m = o.margin ?? 0;
    if (o.paper === "photo") { const k = 842 / Math.max(p.w, p.h); w = p.w * k; h = p.h * k; W = w + 2 * m; H = h + 2 * m; } else {
      [W, H] = PAPER[o.paper];
      if (p.w > p.h) [W, H] = [H, W];
      const k = Math.min((W - 2 * m) / p.w, (H - 2 * m) / p.h);
      w = p.w * k; h = p.h * k;
    }
    const f = (v: number) => v.toFixed(2);
    const draw = `q ${f(w)} 0 0 ${f(h)} ${f((W - w) / 2)} ${f((H - h) / 2)} cm /P Do Q`;
    object(n, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(W)} ${f(H)}] /Resources << /XObject << /P ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`));
    object(n + 1, () => put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    const size = p.jpeg instanceof Blob ? p.jpeg.size : p.jpeg.length;
    object(n + 2, () => { put(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${size} >>\nstream\n`); put(p.jpeg); put("\nendstream"); });
  });
  const table = at, total = 4 + pages.length * 3;
  put(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) put(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  put(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}
const utf16 = (s: string) => "<FEFF" + Array.from({ length: s.length }, (_, i) => s.charCodeAt(i).toString(16).padStart(4, "0")).join("").toUpperCase() + ">";
