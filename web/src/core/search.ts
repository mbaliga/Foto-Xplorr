import { isAnimated, isLive, isPanorama, isRaw, isScreenshot, markKey, takenOf, type Marks } from "./albums";
import type { Item } from "./types";

/**
 * Fotoz's query language (core/search SearchQuery.kt), the part that needs no recognition model:
 * bare words over every text there is, field:value, after: and before:, dates in words, "-" or "not", "or", quotes.
 * Everything typed has to hold; "or" makes two terms alternatives.
 */
export type Term =
  | { t: "word"; v: string; not?: boolean }
  | { t: "field"; f: string; v: string; op: "" | ">" | "<" | ">=" | "<="; not?: boolean }
  | { t: "date"; from: number; to: number; label: string; not?: boolean }
  | { t: "any"; of: Term[]; not?: boolean };

const ALIAS: Record<string, string> = {
  name: "name", filename: "name", file: "name", folder: "folder", album: "folder", in: "folder", tag: "tag", tags: "tag", type: "type", kind: "type", format: "type",
  is: "is", camera: "camera", make: "camera", model: "camera", lens: "lens", iso: "iso", width: "width", height: "height", size: "size", note: "note",
};
const NUMERIC = new Set(["iso", "width", "height", "size"]);
const NOISE = new Set("a an the my me all any some picture pictures pic pics photo photos image images shot shots show find with that this taken made saved from at on to was were is are and of in".split(" "));
const MONTHS = "january february march april may june july august september october november december".split(" ");

export function parse(raw: string, now = new Date()): Term[] {
  const tokens = [...raw.matchAll(/(-?)(?:([a-z]+):)?"([^"]*)"?|(\S+)/gi)].map((m) => (m[4] !== undefined ? { text: m[4], quoted: false } : { text: (m[1] ?? "") + (m[2] ? m[2] + ":" : "") + m[3], quoted: !m[2] }));
  const out: Term[] = [];
  let or = false, not = false;
  for (let i = 0; i < tokens.length; i++) {
    const { text, quoted } = tokens[i]!, low = text.toLowerCase();
    if (!quoted && low === "or" && out.length) { or = true; continue; }
    if (!quoted && low === "not") { not = true; continue; }
    let term: Term | null = null;
    if (!quoted) {
      const d = phrase(tokens.map((t) => (t.quoted ? "" : t.text.toLowerCase())), i, now);
      if (d) { term = d.term; i = d.next - 1; }
    }
    term ??= single(text, quoted, now);
    if (term) {
      if (not) term.not = true;
      const last = out[out.length - 1];
      if (or && last) out[out.length - 1] = last.t === "any" ? { t: "any", of: [...last.of, term] } : { t: "any", of: [last, term] };
      else out.push(term);
    }
    or = not = false;
  }
  return out;
}

function single(text: string, quoted: boolean, now: Date): Term | null {
  const not = !quoted && text.startsWith("-") && text.length > 1;
  const body = not ? text.slice(1) : text;
  const mark = <T extends Term>(t: T): T => (not ? { ...t, not: true } : t);
  if (!quoted && body.startsWith("#") && body.length > 1) return mark({ t: "field", f: "tag", v: body.slice(1).toLowerCase(), op: "" });
  const c = quoted ? -1 : body.indexOf(":");
  if (c > 0 && c < body.length - 1) {
    const key = body.slice(0, c).toLowerCase(), value = body.slice(c + 1);
    if (/^(after|since|before|until)$/.test(key)) {
      const w = windowOf(value.toLowerCase(), now);
      if (w) return mark(key === "after" || key === "since" ? { t: "date", from: w.from, to: Infinity, label: `after ${w.label}` } : { t: "date", from: -Infinity, to: w.from, label: `before ${w.label}` });
    }
    const f = ALIAS[key];
    if (f) { const m = /^(>=|<=|>|<)?(.*)$/.exec(value)!; return mark({ t: "field", f, v: m[2]!.toLowerCase(), op: NUMERIC.has(f) ? ((m[1] ?? "") as "") : "" }); }
  }
  if (!body.trim() || (!quoted && NOISE.has(body.toLowerCase()))) return null;
  return mark({ t: "word", v: body.toLowerCase() });
}

interface Window { from: number; to: number; label: string }
const span = (y: number, m: number, d: number, y2: number, m2: number, d2: number, label: string): Window => ({ from: +new Date(y, m, d), to: +new Date(y2, m2, d2), label });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const monthOf = (w: string) => MONTHS.findIndex((m) => m === w || m.slice(0, 3) === w || (w === "sept" && m === "september"));

function windowOf(v: string, now: Date): Window | null {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
  if (m) return span(+m[1]!, +m[2]! - 1, +m[3]!, +m[1]!, +m[2]! - 1, +m[3]! + 1, v);
  m = /^(\d{4})-(\d{1,2})$/.exec(v);
  if (m && +m[2]! >= 1 && +m[2]! <= 12) return span(+m[1]!, +m[2]! - 1, 1, +m[1]!, +m[2]!, 1, `${cap(MONTHS[+m[2]! - 1]!)} ${m[1]}`);
  if (/^(19|20)\d\d$/.test(v)) return span(+v, 0, 1, +v + 1, 0, 1, v);
  const i = monthOf(v);
  if (i >= 0) { const y = i <= now.getMonth() ? now.getFullYear() : now.getFullYear() - 1; return span(y, i, 1, y, i + 1, 1, `${cap(MONTHS[i]!)} ${y}`); }
  return null;
}

function phrase(w: string[], i: number, now: Date): { term: Term; next: number } | null {
  const y = now.getFullYear(), mo = now.getMonth(), d = now.getDate();
  const made = (x: Window, next: number) => ({ term: { t: "date", ...x } as Term, next });
  const first = w[i]!, second = w[i + 1] ?? "";
  if (first === "today") return made(span(y, mo, d, y, mo, d + 1, "today"), i + 1);
  if (first === "yesterday") return made(span(y, mo, d - 1, y, mo, d, "yesterday"), i + 1);
  if (first === "last" || first === "past" || first === "this") {
    const back = first === "this" ? 0 : 1, monday = d - ((now.getDay() + 6) % 7);
    const label = `${first === "past" ? "last" : first} ${second.replace(/s$/, "")}`;
    if (/^weeks?$/.test(second)) return made(span(y, mo, monday - 7 * back, y, mo, monday - 7 * back + 7, label), i + 2);
    if (/^months?$/.test(second)) return made(span(y, mo - back, 1, y, mo - back + 1, 1, label), i + 2);
    if (/^years?$/.test(second)) return made(span(y - back, 0, 1, y - back + 1, 0, 1, label), i + 2);
    return null;
  }
  // "may" and "march" are also words; as dates they need to stand alone or before a year, which is how people type them.
  const m = monthOf(first);
  if (m >= 0 && /^(19|20)\d\d$/.test(second)) return made(span(+second, m, 1, +second, m + 1, 1, `${cap(MONTHS[m]!)} ${second}`), i + 2);
  const x = windowOf(first, now);
  return x ? made(x, i + 1) : null;
}

const IS: Record<string, (i: Item, m: Marks) => boolean> = {
  video: (i) => i.kind === "video", photo: (i) => i.kind !== "video", raw: isRaw, live: isLive, animated: isAnimated, screenshot: isScreenshot, panorama: isPanorama,
  sphere: (i) => !!i.meta?.sphere, favourite: (i, m) => !!m.get(markKey(i))?.fav, tagged: (i, m) => !!m.get(markKey(i))?.tags?.length, located: (i) => !!i.meta?.gps,
};
const isWord = (v: string) => (v === "fav" || v.startsWith("favo") ? "favourite" : v.replace(/s$/, ""));

function sizeOf(v: string): number { const m = /^([\d.]+)\s*(kb|mb|gb|k|m|g)?b?$/.exec(v); return m ? +m[1]! * ({ k: 1e3, m: 1e6, g: 1e9 }[m[2]?.[0] ?? ""] ?? 1) : NaN; }

export function matcher(terms: Term[], marks: Marks): (i: Item) => boolean {
  const text = (i: Item) => {
    const m = marks.get(markKey(i));
    return [i.name, i.folder, i.ext, i.meta?.camera, i.meta?.lens, m?.note, ...(m?.tags ?? [])].filter(Boolean).join("\n").toLowerCase();
  };
  const holds = (t: Term, i: Item, words: () => string): boolean => {
    let ok = false;
    if (t.t === "any") ok = t.of.some((x) => holds(x, i, words));
    else if (t.t === "date") { const at = takenOf(i, marks); ok = at >= t.from && at < t.to; }
    else if (t.t === "word") { const k = isWord(t.v); ok = words().includes(t.v) || (k !== "photo" && !!IS[k]?.(i, marks)); }
    else {
      const m = marks.get(markKey(i));
      switch (t.f) {
        case "name": ok = i.name.toLowerCase().includes(t.v); break;
        case "folder": ok = i.folder.toLowerCase().includes(t.v); break;
        case "tag": ok = !!m?.tags?.some((x) => x.toLowerCase().includes(t.v)); break;
        case "note": ok = !!m?.note?.toLowerCase().includes(t.v); break;
        case "type": ok = i.ext === t.v || (t.v === "jpeg" && i.ext === "jpg") || (t.v === "jpg" && i.ext === "jpeg") || !!IS[isWord(t.v)]?.(i, marks); break;
        case "is": ok = !!IS[isWord(t.v)]?.(i, marks); break;
        case "camera": ok = !!i.meta?.camera?.toLowerCase().includes(t.v); break;
        case "lens": ok = !!i.meta?.lens?.toLowerCase().includes(t.v); break;
        default: {
          const have = t.f === "iso" ? i.meta?.exposure?.iso : t.f === "width" ? i.meta?.w : t.f === "height" ? i.meta?.h : i.size;
          const want = t.f === "size" ? sizeOf(t.v) : +t.v;
          ok = have !== undefined && !Number.isNaN(want) && (t.op === ">" ? have > want : t.op === "<" ? have < want : t.op === ">=" ? have >= want : t.op === "<=" ? have <= want : t.f === "size" ? Math.abs(have - want) < want * 0.05 : have === want);
        }
      }
    }
    return t.not ? !ok : ok;
  };
  return (i) => { let s: string | undefined; const words = () => (s ??= text(i)); return terms.every((t) => holds(t, i, words)); };
}

export function label(t: Term): string {
  const s = t.t === "word" ? t.v : t.t === "date" ? t.label : t.t === "any" ? t.of.map(label).join(" or ") : t.f === "tag" ? `#${t.v}` : t.f === "is" ? t.v : `${t.f} ${t.op}${t.v}`;
  return t.not ? `not ${s}` : s;
}
