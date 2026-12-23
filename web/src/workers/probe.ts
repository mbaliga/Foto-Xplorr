import exifr from "exifr";
import { readHead, upright } from "../core/dims";
import { dateInName, exifDate } from "../core/dates";
import { blobReader, readMovie } from "../core/mp4";
import { largestJpeg } from "../core/rawpreview";
import type { Exposure, Kind, Meta } from "../core/types";

type Tags = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);

async function tags(b: Blob): Promise<Tags> {
  try {
    return (await exifr.parse(b, {
      tiff: true, ifd0: true, exif: true, gps: true, xmp: false, icc: false, iptc: false, jfif: false, ihdr: false, interop: false, ifd1: false,
      translateValues: false, reviveValues: false, mergeOutput: true,
    } as unknown as Parameters<typeof exifr.parse>[1])) ?? {};
  } catch { return {}; }
}

function fromTags(t: Tags, m: Meta): void {
  const model = String(t.Model ?? "").replace(/\0/g, "").trim(), make = String(t.Make ?? "").replace(/\0/g, "").trim();
  if (model) m.camera = make && !model.toLowerCase().startsWith(make.split(" ")[0]!.toLowerCase()) ? `${titled(make)} ${model}` : model;
  const lens = String(t.LensModel ?? "").replace(/\0/g, "").trim();
  if (lens) m.lens = lens;
  const e: Exposure = { fNumber: num(t.FNumber), seconds: num(t.ExposureTime), iso: num(Array.isArray(t.ISO) ? t.ISO[0] : t.ISO), mm: num(t.FocalLength), mm35: num(t.FocalLengthIn35mmFormat) };
  if (Object.values(e).some((v) => v !== undefined)) m.exposure = JSON.parse(JSON.stringify(e)) as Exposure;
  const at = exifDate(t.DateTimeOriginal) ?? exifDate(t.CreateDate) ?? exifDate(t.ModifyDate);
  if (at) m.taken = at;
  if (typeof t.latitude === "number" && typeof t.longitude === "number" && (t.latitude || t.longitude) && Math.abs(t.latitude) <= 90 && Math.abs(t.longitude) <= 180) m.gps = [t.latitude, t.longitude];
}
const titled = (s: string) => (s === s.toUpperCase() && s.length > 4 ? s.charAt(0) + s.slice(1).toLowerCase() : s);
const turnOf = (t: Tags) => { const o = Number(t.Orientation); return o >= 1 && o <= 8 ? o : 1; };

/** Everything the gallery wants to know about a file, without decoding the picture. */
export async function probe(file: File, kind: Kind, ext: string): Promise<Meta> {
  const m: Meta = { w: 0, h: 0, read: true };
  if (kind === "video") {
    if (["mp4", "m4v", "mov", "3gp", "3g2"].includes(ext)) {
      const v = await readMovie(blobReader(file));
      if (v.w) { m.w = v.w; m.h = v.h!; }
      if (v.duration) m.duration = v.duration;
      if (v.taken) m.taken = v.taken;
      if (v.gps) m.gps = v.gps;
      if (v.camera) m.camera = v.camera;
    }
  } else if (kind === "raw") {
    const t = await tags(file);
    fromTags(t, m);
    if (file.size <= 160 * 1024 * 1024) {
      const all = new Uint8Array(await file.arrayBuffer());
      const at = largestJpeg(all);
      if (at) {
        const inner = file.slice(at[0], at[0] + at[1], "image/jpeg");
        const it = await tags(inner);
        if (!m.camera) fromTags(it, m);
        const own = turnOf(it);
        const turn = own > 1 ? 1 : turnOf(t);
        const head = readHead(all.subarray(at[0], at[0] + at[1]));
        if (head) [m.w, m.h] = upright(head.w, head.h, own > 1 ? own : turn);
        m.preview = [at[0], at[1], turn];
      }
    }
  } else {
    const first = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
    const head = readHead(first);
    if (ext === "svg") svgSize(new TextDecoder().decode(first), m);
    else {
      const t = await tags(file);
      fromTags(t, m);
      if (head) {
        [m.w, m.h] = head.upright ? [head.w, head.h] : upright(head.w, head.h, turnOf(t));
        if (head.animated) m.animated = true;
      }
      const text = new TextDecoder("latin1").decode(first);
      if (/GPano:ProjectionType[=>"'\s]+equirectangular/i.test(text) && Math.abs(m.w / (m.h || 1) - 2) < 0.02) m.sphere = true;
      const motion = motionOffset(text, file.size);
      if (motion && new TextDecoder("latin1").decode(await file.slice(motion + 4, motion + 8).arrayBuffer()) === "ftyp") m.motionAt = motion;
    }
  }
  m.taken ??= dateInName(file.name);
  if (m.taken === undefined) delete m.taken;
  return m;
}

/** Where a Motion Photo's video starts: Google's older offset from the end, or the newer list of parts. */
export function motionOffset(xmp: string, size: number): number | undefined {
  const old = /MicroVideoOffset="(\d+)"/.exec(xmp);
  if (old) return size - +old[1]!;
  if (!/MotionPhoto="1"/.test(xmp)) return undefined;
  const part = /<Container:Item\b[^>]*Item:Semantic="MotionPhoto"[^>]*>/.exec(xmp)?.[0];
  const n = part && /Item:Length="(\d+)"/.exec(part);
  return n ? size - +n[1]! : undefined;
}

function svgSize(text: string, m: Meta): void {
  const tag = /<svg\b[^>]*>/i.exec(text)?.[0] ?? "";
  const px = (k: string) => { const v = new RegExp(`\\s${k}\\s*=\\s*["']\\s*([\\d.]+)(px)?\\s*["']`, "i").exec(tag); return v ? +v[1]! : 0; };
  const box = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag);
  const w = px("width") || (box ? +box[1]! : 0), h = px("height") || (box ? +box[2]! : 0);
  if (w && h) { m.w = Math.round(w); m.h = Math.round(h); }
}
