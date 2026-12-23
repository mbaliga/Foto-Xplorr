import { isHeic } from "../core/kinds";
import type { Kind, Meta } from "../core/types";

/** Thrown when only the page itself can draw this file (SVG), or when nothing here can. */
export class CannotDecode extends Error { constructor(m = "cannot decode") { super(m); this.name = "CannotDecode"; } }

async function bitmap(b: Blob, turned = true): Promise<ImageBitmap> {
  try { return await createImageBitmap(b, { imageOrientation: turned ? "from-image" : "none" }); } catch (e) {
    if (e instanceof TypeError) return createImageBitmap(b);
    throw e;
  }
}

/** The whole picture, upright. */
export async function decode(file: Blob, kind: Kind, ext: string, meta: Pick<Meta, "preview"> = {}): Promise<ImageBitmap> {
  if (kind === "raw") {
    if (!meta.preview) throw new CannotDecode("no picture inside this RAW file");
    const [at, n, turn] = meta.preview;
    const bmp = await bitmap(file.slice(at, at + n, "image/jpeg"));
    return turn > 1 ? turnBitmap(bmp, turn) : bmp;
  }
  if (ext === "svg" || kind === "video") throw new CannotDecode("page only");
  try { return await bitmap(file); } catch (e) {
    if (isHeic(ext)) return heic(file);
    throw new CannotDecode(String(e));
  }
}

/** libheif is LGPL-3.0 and large: loaded only when a browser cannot open HEIC by itself. */
async function heic(file: Blob): Promise<ImageBitmap> {
  const lib = (await import("libheif-js/wasm-bundle")).default;
  const images = new lib.HeifDecoder().decode(new Uint8Array(await file.arrayBuffer()));
  const image = images[0];
  if (!image) throw new CannotDecode("no picture in this HEIC file");
  const w = image.get_width(), h = image.get_height();
  if (w * h > 120e6) throw new CannotDecode("too large");
  const data = new ImageData(w, h);
  await new Promise<void>((res, rej) => image.display({ data: data.data, width: w, height: h }, (r) => (r ? res() : rej(new CannotDecode("HEIC")))));
  return createImageBitmap(data);
}

/** Applies EXIF orientation 2 to 8 by hand, for pictures that came without the note. */
export function turnBitmap(b: ImageBitmap, o: number): ImageBitmap {
  const swap = o >= 5;
  const c = new OffscreenCanvas(swap ? b.height : b.width, swap ? b.width : b.height);
  const g = c.getContext("2d")!;
  const w = b.width, h = b.height;
  const t: Record<number, [number, number, number, number, number, number]> = {
    2: [-1, 0, 0, 1, w, 0], 3: [-1, 0, 0, -1, w, h], 4: [1, 0, 0, -1, 0, h], 5: [0, 1, 1, 0, 0, 0], 6: [0, 1, -1, 0, h, 0], 7: [0, -1, -1, 0, h, w], 8: [0, -1, 1, 0, 0, w],
  };
  if (t[o]) g.setTransform(...t[o]);
  g.drawImage(b, 0, 0);
  b.close();
  return c.transferToImageBitmap();
}
