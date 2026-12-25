import type { Kind } from "./types";

const PHOTO = new Set("jpg jpeg jpe jfif png apng gif webp avif bmp ico svg heic heif hif jxl tif tiff".split(" "));
const RAW = new Set("cr2 cr3 crw nef nrw arw srf sr2 dng orf rw2 raf pef srw x3f 3fr iiq erf mrw rwl kdc dcr mos".split(" "));
const VIDEO = new Set("mp4 m4v mov webm mkv 3gp 3g2 avi mts m2ts ogv mpg mpeg".split(" "));

export function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i + 1).toLowerCase() : "";
}
export function stemOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(0, i) : name;
}

/** By name first, then by the type the system gave. Null for anything that isn't a picture or a video. */
export function kindOf(name: string, type = ""): Kind | null {
  if (name.startsWith("._")) return null; // macOS leaves these beside real files on other drives
  const ext = extOf(name);
  if (RAW.has(ext)) return "raw";
  if (PHOTO.has(ext)) return "photo";
  if (VIDEO.has(ext)) return "video";
  if (type.startsWith("image/")) return "photo";
  if (type.startsWith("video/")) return "video";
  return null;
}

const MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", jpe: "image/jpeg", jfif: "image/jpeg", png: "image/png", apng: "image/apng", gif: "image/gif",
  webp: "image/webp", avif: "image/avif", bmp: "image/bmp", ico: "image/x-icon", svg: "image/svg+xml", heic: "image/heic", heif: "image/heif",
  hif: "image/heif", jxl: "image/jxl", tif: "image/tiff", tiff: "image/tiff", mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime",
  webm: "video/webm", mkv: "video/x-matroska", "3gp": "video/3gpp", ogv: "video/ogg", pdf: "application/pdf", zip: "application/zip",
};
export function mimeOf(name: string, fallback = "application/octet-stream"): string { return MIME[extOf(name)] ?? fallback; }

export function isHeic(ext: string): boolean { return ext === "heic" || ext === "heif" || ext === "hif"; }

/** Files that open as pictures by their first bytes, for those that came without an extension. */
export function sniffKind(b: Uint8Array): Kind | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "photo";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "photo";
  const s = String.fromCharCode(...b.subarray(0, 16));
  if (s.startsWith("GIF8") || (s.startsWith("RIFF") && s.slice(8, 12) === "WEBP")) return "photo";
  if (s.slice(4, 8) === "ftyp") return /^(avif|avis|heic|heix|heim|heis|hevc|mif1|msf1)/.test(s.slice(8, 12)) ? "photo" : "video";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video";
  return null;
}
