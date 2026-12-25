import { extOf, stemOf } from "../core/kinds";
import { uniqueNames } from "./zip";

/**
 * Rule-based rename. The tokens and the collision rule are Fotoz's own (core/organize RenamePattern and
 * BulkRenamePlanner): {orig} {counter} {counter:3} {yyyy} {yy} {MM} {dd} {HH} {mm} {ss}, with {camera} and {folder}
 * added here. An unknown token stays visible. The extension is never touched, and no two files get one name.
 */
export interface Subject { name: string; taken: number; camera?: string; folder?: string }
export interface Rules { pattern: string; startAt: number; find?: string; replace?: string; letters?: "as is" | "lower" | "upper" }

const pad = (n: number, w: number) => String(n).padStart(w, "0");

export function expand(pattern: string, s: Subject, counter: number): string {
  const d = new Date(s.taken);
  return pattern.replace(/\{([a-zA-Z]+)(?::(\d+))?\}/g, (all, token: string, width?: string) => {
    switch (token) {
      case "counter": return pad(counter, width ? +width : 1);
      case "orig": return stemOf(s.name);
      case "yyyy": return pad(d.getFullYear(), 4);
      case "yy": return pad(d.getFullYear() % 100, 2);
      case "MM": return pad(d.getMonth() + 1, 2);
      case "dd": return pad(d.getDate(), 2);
      case "HH": return pad(d.getHours(), 2);
      case "mm": return pad(d.getMinutes(), 2);
      case "ss": return pad(d.getSeconds(), 2);
      case "camera": return s.camera ?? "";
      case "folder": return s.folder?.split("/").pop() ?? "";
      default: return all;
    }
  });
}

export const cleanStem = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^[. ]+|[. ]+$/g, "");

/** New names in the order given. `existing` are names in the same place that aren't part of this rename. */
export function planNames(subjects: Subject[], r: Rules, existing: Iterable<string> = []): string[] {
  const names = subjects.map((s, i) => {
    let stem = r.pattern.trim() ? expand(r.pattern, s, r.startAt + i) : stemOf(s.name);
    if (r.find) stem = stem.split(r.find).join(r.replace ?? "");
    if (r.letters === "lower") stem = stem.toLowerCase();
    if (r.letters === "upper") stem = stem.toUpperCase();
    stem = cleanStem(stem) || cleanStem(stemOf(s.name)) || "photo";
    const ext = s.name.slice(stemOf(s.name).length);
    return stem + ext;
  });
  return uniqueNames(names, existing);
}

/** A new extension on the same stem. */
export function withExt(name: string, ext: string): string { return extOf(name) ? `${stemOf(name)}.${ext}` : `${name}.${ext}`; }
