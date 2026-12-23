import { useEffect, useMemo, useState } from "preact/hooks";
import { app, goTo, mark, markOf, say, search, taken, type State } from "../app/state";
import { inAlbum, placeId, SMART, tagList } from "../core/albums";
import { clock, fullDate, shortMonthYear } from "../core/dates";
import { bytes, coords, count, length, shutter } from "../core/format";
import { picture } from "../core/media";
import { useStore } from "../core/store";
import type { Item } from "../core/types";
import { curve, histogram } from "../viewer/histogram";

/** The top room over the grid: what is being looked at, in numbers. */
export function AlbumInfo() {
  const s = useStore(app, (x: State) => x);
  const facts = useMemo(() => {
    const t = s.shown.map(taken), cams = new Map<string, number>();
    let size = 0, videos = 0, secs = 0;
    for (const i of s.shown) { size += i.size + (i.raw?.size ?? 0) + (i.live?.size ?? 0); if (i.kind === "video") { videos++; secs += i.meta?.duration ?? 0; } if (i.meta?.camera) cams.set(i.meta.camera, (cams.get(i.meta.camera) ?? 0) + 1); }
    return { size, videos, secs, from: t.length ? Math.min(...bounds(t)) : 0, to: t.length ? Math.max(...bounds(t)) : 0, cams: [...cams].sort((a, b) => b[1] - a[1]).slice(0, 6) };
  }, [s.shown, s.version]);
  const n = s.shown.length;
  return (
    <div class="info" data-testid="album-info">
      <div class="fact big"><b>{albumName(s)}</b><span>{count(n - facts.videos, "photo")}{facts.videos ? `, ${count(facts.videos, "video")}` : ""}</span></div>
      {n > 0 && <div class="fact"><b>{shortMonthYear(facts.from) === shortMonthYear(facts.to) ? shortMonthYear(facts.from) : `${shortMonthYear(facts.from)} to ${shortMonthYear(facts.to)}`}</b><span>{bytes(facts.size)}{facts.secs ? `, ${length(facts.secs)} of video` : ""}</span></div>}
      {facts.cams.length > 0 && <div class="fact words">{facts.cams.map(([c, k]) => <button type="button" class="word" key={c} onClick={() => search(`camera:"${c}"`)}>{c}<span class="aside">{k}</span></button>)}</div>}
    </div>
  );
}
const bounds = (t: number[]): number[] => { let a = Infinity, b = -Infinity; for (const x of t) { if (x < a) a = x; if (x > b) b = x; } return [a, b]; };
export function albumName(s: Pick<State, "album">): string {
  const v = s.album.slice(s.album.indexOf(":") + 1);
  return s.album.startsWith("folder:") ? v.split("/").pop()! : s.album.startsWith("tag:") ? `#${v}` : s.album.startsWith("place:") ? "Near here" : (SMART.find((x) => x.id === s.album) ?? SMART[0]!).name;
}

/** The top room over an open photo: what the file says, and what you add to it. */
export function PhotoInfo(p: { item: Item }) {
  const { item: i } = p, m = i.meta, s = useStore(app, (x: State) => x);
  const own = markOf(i), at = taken(i), e = m?.exposure;
  const [bars, setBars] = useState<ReturnType<typeof histogram> | null>(null);
  const [tag, setTag] = useState("");
  useEffect(() => {
    let on = true;
    setBars(null);
    picture(i, "small", 0).then(async (u) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement("canvas"); c.width = 160; c.height = 120; const g = c.getContext("2d", { willReadFrequently: true })!; g.drawImage(im, 0, 0, 160, 120); if (on) setBars(histogram(g.getImageData(0, 0, 160, 120).data)); }).catch(() => {});
    return () => { on = false; };
  }, [i]);
  const all = useMemo(() => tagList(s.items, s.marks).map((t) => t.name).filter((t) => !own.tags?.includes(t)).slice(0, 6), [s.marks, i]);
  const addTag = (t: string) => { const v = t.trim().replace(/^#/, ""); if (v) mark([i], (x) => ({ ...x, tags: [...new Set([...(x.tags ?? []), v])] })); setTag(""); };
  const near = m?.gps ? s.items.filter(inAlbum(`place:${placeId(m.gps)}`, s.marks)).length : 0;
  const mp = m?.w ? (m.w * m.h) / 1e6 : 0;
  return (
    <div class="info photo-info" data-testid="photo-info">
      <div class="fact big"><b class="path">{i.name}</b><span>{fullDate(at)}, {clock(at)}{!m?.taken && !own.taken && <> · date of the file</>}</span>{i.folder && <span>{i.folder.replaceAll("/", " / ")}</span>}</div>
      <div class="fact">
        <b>{m?.w ? `${m.w} × ${m.h}` : "Size not known"}</b>
        <span>{[i.ext.toUpperCase(), mp >= 0.1 ? `${mp < 10 ? mp.toFixed(1) : Math.round(mp)} MP` : "", m?.duration ? length(m.duration) : "", bytes(i.size)].filter(Boolean).join(" · ")}</span>
        {i.raw && <span>with {i.raw.name}, {bytes(i.raw.size)}</span>}{i.live && <span>with {i.live.name}, {bytes(i.live.size)}</span>}
      </div>
      {(m?.camera || e) && (
        <div class="fact"><b>{m?.camera ?? "Camera"}</b>{m?.lens && <span>{m.lens}</span>}
          {e && <span class="exposure">{[e.fNumber && `f/${+e.fNumber.toFixed(1)}`, e.seconds && shutter(e.seconds), e.iso && `ISO ${e.iso}`, (e.mm35 ?? e.mm) && `${Math.round((e.mm35 ?? e.mm)!)} mm`].filter(Boolean).map((t) => <span key={t as string}>{t}</span>)}</span>}
        </div>
      )}
      {bars && <svg class="histogram" viewBox="0 0 160 56" preserveAspectRatio="none" role="img" aria-label="Brightness of the photo, dark to light">{bars.map((v, k) => <path key={k} d={curve(v, 160, 56)} class={`c${k}`} />)}</svg>}
      {m?.gps && (
        <div class="fact"><b class="coords">{coords(m.gps, 4)}</b>
          <span class="inline"><button type="button" class="word" onClick={() => navigator.clipboard?.writeText(`${m.gps![0]}, ${m.gps![1]}`).then(() => say("Copied."), () => say("The browser didn't allow that."))}>Copy</button>
            {near > 1 && <button type="button" class="word" onClick={() => { app.set({ open: null, room: null }); goTo(`place:${placeId(m.gps!)}`); }}>{near} taken near here</button>}</span>
        </div>
      )}
      <div class="fact yours">
        <div class="tags">
          {own.tags?.map((t) => <button type="button" class="chip on" key={t} onClick={() => mark([i], (x) => ({ ...x, tags: x.tags?.filter((y) => y !== t) }))} aria-label={`Remove the tag ${t}`}>#{t}</button>)}
          {all.map((t) => <button type="button" class="chip" key={t} onClick={() => addTag(t)} aria-label={`Add the tag ${t}`}>#{t}</button>)}
          <form onSubmit={(x) => { x.preventDefault(); addTag(tag); }}><input class="bare-input" value={tag} onInput={(x) => setTag(x.currentTarget.value)} onBlur={() => addTag(tag)} placeholder="Add a tag" aria-label="Add a tag" enterkeyhint="done" data-testid="tag-input" /></form>
        </div>
        <textarea class="bare-input note" rows={2} value={own.note ?? ""} placeholder="Note" aria-label="Note" onChange={(x) => mark([i], (y) => ({ ...y, note: x.currentTarget.value.trim() }))} data-testid="note-input" />
      </div>
    </div>
  );
}
