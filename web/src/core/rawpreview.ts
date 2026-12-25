/**
 * Finds the JPEG a camera keeps inside its RAW file.
 * From Fylz's web viewer (mbaliga/Fyl-Manager, viewer/src/plugins/raw/jpeg.ts, Apache-2.0, same owner); changed to
 * scan one buffer in place.
 */
export function jpegLength(b: Uint8Array, start: number): number {
  let p = start + 2;
  while (p + 2 <= b.length) {
    if (b[p] !== 0xff) return 0;
    const m = b[p + 1]!;
    if (m === 0xd9) return p + 2 - start;
    if (m === 0xff) { p++; continue; }
    if ((m >= 0xd0 && m <= 0xd7) || m === 0x01) { p += 2; continue; }
    if (p + 4 > b.length) return 0;
    p += 2 + ((b[p + 2]! << 8) | b[p + 3]!);
    if (m === 0xda) while (p + 1 < b.length) { // picture data: on to the next real marker
      if (b[p] === 0xff && b[p + 1] !== 0x00 && !(b[p + 1]! >= 0xd0 && b[p + 1]! <= 0xd7)) break;
      p++;
    }
  }
  return 0;
}

/** [offset, length] of the largest embedded JPEG, or null. Skips lossless JPEG (SOF3), which is sensor data. */
export function largestJpeg(b: Uint8Array): [number, number] | null {
  let best: [number, number] | null = null;
  for (let i = b.indexOf(0xff, 1); i >= 0 && i + 3 < b.length; ) {
    const m = b[i + 3]!;
    if (b[i + 1] === 0xd8 && b[i + 2] === 0xff && (m === 0xe0 || m === 0xe1 || m === 0xdb || m === 0xee || m === 0xc4 || m === 0xc0)) {
      const n = jpegLength(b, i);
      if (n > 1024) {
        if (!lossless(b, i, n) && (!best || n > best[1])) best = [i, n];
        i = b.indexOf(0xff, i + n);
        continue;
      }
    }
    i = b.indexOf(0xff, i + 1);
  }
  return best;
}

function lossless(b: Uint8Array, at: number, n: number): boolean {
  for (let p = at + 2; p + 4 < at + n && b[p] === 0xff; ) {
    const m = b[p + 1]!;
    if (m === 0xc3) return true;
    if (m === 0xda || (m >= 0xc0 && m <= 0xc2)) return false;
    p += 2 + ((b[p + 2]! << 8) | b[p + 3]!);
  }
  return false;
}
