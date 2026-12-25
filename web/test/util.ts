import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Item, Meta } from "../src/core/types";
import { extOf, kindOf } from "../src/core/kinds";

export const root = join(import.meta.dirname, "..");
export const bytes = (p: string) => new Uint8Array(readFileSync(join(root, p)));
export const picture = (p: string) => bytes(`e2e/pictures/${p}`);
export const sample = (p: string) => bytes(`../testdata/formats/${p}`);
export const join8 = (parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));

export function item(path: string, meta: Partial<Meta> = {}, more: Partial<Item> = {}): Item {
  const name = path.split("/").pop()!;
  return { id: `s/${path}`, name, path, folder: path.split("/").slice(0, -1).join("/"), size: 1000, modified: Date.UTC(2026, 0, 1), kind: kindOf(name)!, ext: extOf(name), sourceId: "s", file: async () => new File([], name), meta: { w: 4000, h: 3000, ...meta }, ...more };
}
