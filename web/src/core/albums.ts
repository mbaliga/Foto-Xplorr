import { dateInName } from "./dates";
import type { Item, Mark } from "./types";

export type Marks = Map<string, Mark>;
/** Marks follow a photo between visits and between ways of opening it, so they hang on its name and size. */
export const markKey = (i: Pick<Item, "name" | "size">) => `${i.name}|${i.size}`;

export function takenOf(i: Item, marks?: Marks): number {
  return marks?.get(markKey(i))?.taken ?? i.meta?.taken ?? (i.meta ? undefined : dateInName(i.name)) ?? i.modified;
}

/** Same rule as the app: the word in the file's name or its folder's. */
export const isScreenshot = (i: Item) => /screen[\s_-]?shot|bildschirmfoto|capture d.?écran|screen recording/i.test(i.name) || /screenshots?$/i.test(i.folder);
export const isPanorama = (i: Item) => !!i.meta?.sphere || (i.kind !== "video" && !!i.meta?.h && !isScreenshot(i) && (i.meta.w / i.meta.h >= 2.2 || i.meta.h / i.meta.w >= 2.6) && Math.max(i.meta.w, i.meta.h) >= 1000);
export const isAnimated = (i: Item) => !!i.meta?.animated;
export const isLive = (i: Item) => !!i.live || !!i.meta?.motionAt;
export const isRaw = (i: Item) => i.kind === "raw" || !!i.raw;
export const LARGE = 25e6;

export interface Smart { id: string; name: string; has(i: Item, marks: Marks): boolean; always?: boolean }
export const SMART: Smart[] = [
  { id: "all", name: "Photos", has: () => true, always: true },
  { id: "favourites", name: "Favourites", has: (i, m) => !!m.get(markKey(i))?.fav, always: true },
  { id: "videos", name: "Videos", has: (i) => i.kind === "video" },
  { id: "live", name: "Live", has: isLive },
  { id: "panoramas", name: "Panoramas", has: isPanorama },
  { id: "raw", name: "RAW", has: isRaw },
  { id: "animated", name: "Animated", has: isAnimated },
  { id: "screenshots", name: "Screenshots", has: isScreenshot },
  { id: "large", name: "Large files", has: (i) => i.size >= LARGE },
];

export interface Place { id: string; at: [number, number]; count: number }
/** Photos taken near each other, by rounded coordinates about 25 km across. There is no map and there are no names: a name would mean asking a server. */
export function places(items: Item[]): Place[] {
  const cells = new Map<string, { n: number; lat: number; lon: number }>();
  for (const i of items) {
    if (!i.meta?.gps) continue;
    const id = placeId(i.meta.gps), c = cells.get(id) ?? { n: 0, lat: 0, lon: 0 };
    c.n++; c.lat += i.meta.gps[0]; c.lon += i.meta.gps[1];
    cells.set(id, c);
  }
  return [...cells].map(([id, c]) => ({ id, count: c.n, at: [c.lat / c.n, c.lon / c.n] as [number, number] })).sort((a, b) => b.count - a.count);
}
export function placeId([lat, lon]: [number, number]): string { return `${Math.round(lat * 4) / 4},${Math.round((lon * 4) * Math.cos((Math.round(lat * 4) / 4) * Math.PI / 180))}`; }

export interface Folder { path: string; name: string; count: number }
export function folders(items: Item[]): Folder[] {
  const m = new Map<string, number>();
  for (const i of items) m.set(i.folder, (m.get(i.folder) ?? 0) + 1);
  m.delete("");
  return [...m].map(([path, count]) => ({ path, name: path.split("/").pop()!, count })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}
export function tagList(items: Item[], marks: Marks): { name: string; count: number }[] {
  const m = new Map<string, number>();
  for (const i of items) for (const t of marks.get(markKey(i))?.tags ?? []) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
}

/** What the grid is showing: "all", "folder:Goa", "tag:beach", "place:17.5,310". */
export function inAlbum(id: string, marks: Marks): (i: Item) => boolean {
  if (id.startsWith("folder:")) { const f = id.slice(7); return (i) => i.folder === f; }
  if (id.startsWith("tag:")) { const t = id.slice(4); return (i) => !!marks.get(markKey(i))?.tags?.includes(t); }
  if (id.startsWith("place:")) { const p = id.slice(6); return (i) => !!i.meta?.gps && placeId(i.meta.gps) === p; }
  const s = SMART.find((x) => x.id === id) ?? SMART[0]!;
  return (i) => s.has(i, marks);
}
