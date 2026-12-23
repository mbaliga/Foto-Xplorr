import { stemOf } from "./kinds";
import type { Item } from "./types";

/**
 * Files that are one moment: a RAW beside its JPEG, a Live Photo's video beside its picture. The picture is shown and
 * stands for the others; the files themselves stay separate.
 */
export function stack(items: Item[]): Item[] {
  const by = new Map<string, Item[]>();
  for (const it of items) {
    delete it.raw; delete it.live;
    const key = `${it.sourceId}/${it.folder}/${stemOf(it.name).toLowerCase()}`;
    const g = by.get(key);
    if (g) g.push(it); else by.set(key, [it]);
  }
  const hidden = new Set<Item>();
  for (const g of by.values()) {
    if (g.length < 2) continue;
    const photo = g.find((i) => i.kind === "photo" && i.ext !== "svg" && i.ext !== "png" && i.ext !== "gif") ?? g.find((i) => i.kind === "photo");
    if (!photo) continue;
    const raw = g.find((i) => i.kind === "raw");
    if (raw) { photo.raw = raw; hidden.add(raw); }
    const clip = g.find((i) => i.kind === "video" && (i.ext === "mov" || i.ext === "mp4"));
    // A Live Photo's clip is about three seconds. A long video that happens to share a name stays on its own.
    if (clip && (clip.meta?.duration === undefined ? clip.size < 12e6 : clip.meta.duration <= 6) && ["heic", "heif", "jpg", "jpeg"].includes(photo.ext)) { photo.live = clip; hidden.add(clip); }
  }
  return hidden.size ? items.filter((i) => !hidden.has(i)) : items;
}

/** The files behind what was chosen: a stack counts as all of its files. */
export function withPartners(items: Item[]): Item[] { return items.flatMap((i) => [i, i.raw, i.live].filter((x): x is Item => !!x)); }
