import { useEffect, useRef, useState } from "preact/hooks";
import { have, makePicture, picture, cannotShow } from "../core/media";
import type { Item } from "../core/types";
import { isHeic } from "../core/kinds";

/** What this browser turned out not to open by itself, so it isn't tried again for every photo. */
const foreign = new Set<string>();

/** The best picture there is, in steps: the small one at once, then the file itself, or a decoded copy where the browser can't open it. */
export function useMedia(item: Item, here: boolean, deep: boolean): { url?: string; bad: boolean; w: number; h: number; learn: (w: number, h: number) => void; broken: () => void } {
  const [url, setUrl] = useState<string | undefined>(() => have(item, "big") ?? have(item, "small"));
  const [bad, setBad] = useState(false);
  const [size, setSize] = useState<[number, number]>([item.meta?.w || 0, item.meta?.h || 0]);
  const [again, setAgain] = useState(0);
  const own = useRef<string | null>(null);
  useEffect(() => {
    let on = true;
    const stop = new AbortController();
    const show = (u: string) => { if (on) { setUrl(u); setBad(false); } };
    const swap = (b: Blob) => { if (!on) return; const u = URL.createObjectURL(b); const im = new Image(); im.src = u; im.decode().then(() => { if (!on) return URL.revokeObjectURL(u); if (own.current) URL.revokeObjectURL(own.current); own.current = u; setSize([im.naturalWidth || item.meta?.w || 0, im.naturalHeight || item.meta?.h || 0]); show(u); }, () => { URL.revokeObjectURL(u); foreign.add(item.ext); if (on) setAgain((n) => n + 1); }); };
    void (async () => {
      if (item.kind === "video") { picture(item, "small", 0, stop.signal).then(show, () => {}); return; }
      if (!have(item, "small") && !have(item, "big")) picture(item, "small", 0, stop.signal).then((u) => { if (on && !own.current) show(u); }, () => {});
      if (here && item.kind === "photo" && !foreign.has(item.ext)) { const f = await item.file(); return swap(item.ext === "svg" ? new Blob([f], { type: "image/svg+xml" }) : f); }
      await picture(item, "big", 0, stop.signal).then(show);
      if (deep && here) swap((await makePicture(item, { type: "image/jpeg", quality: 0.92, facts: "none" }, stop.signal)).blob);
    })().catch((e: Error) => { if (on && e.name !== "AbortError") setBad(!have(item, "small")); });
    return () => { on = false; stop.abort(); if (own.current) { const u = own.current; own.current = null; setTimeout(() => URL.revokeObjectURL(u), 500); } };
  }, [item, here, again, deep && here && (item.kind === "raw" || foreign.has(item.ext))]);
  useEffect(() => { if (item.meta?.w && !size[0]) setSize([item.meta.w, item.meta.h]); }, [item.meta]);
  return { url, bad: bad || (!url && cannotShow(item)), w: size[0], h: size[1], learn: (w, h) => { if (w && !size[0]) setSize([w, h]); }, broken: () => { if (isHeic(item.ext)) foreign.add(item.ext); } };
}
