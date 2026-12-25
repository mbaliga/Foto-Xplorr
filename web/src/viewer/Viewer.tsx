import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { app, favourite, taken, trouble, type State } from "../app/state";
import { markKey, isLive } from "../core/albums";
import { clock, fullDate } from "../core/dates";
import { length } from "../core/format";
import { have, picture } from "../core/media";
import { createStore, useStore } from "../core/store";
import type { Item } from "../core/types";
import { grid } from "../grid/Grid";
import { Icon } from "../ui/icons";
import { IconButton } from "../ui/parts";
import { useMedia } from "./Slide";
import type { Sphere } from "./sphere";
import { clampView, doubleZoom, fit, HOME, mostZoom, zoomAt, type View } from "./zoom";

/** Choices of the viewer's own room, kept for the visit. */
export const look = createStore({ strip: true, seconds: 4, playing: false, loop: true });
const pick = (s: State) => s;

export function Viewer(p: { onClose: () => void; onRoom: (r: "top" | "bottom" | "right") => void }) {
  const s = useStore(app, pick), { shown, open } = s;
  const index = open ?? 0, item = shown[index];
  const { strip, playing, seconds, loop } = useStore(look, (x) => x);
  const stage = useRef<HTMLDivElement>(null), track = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  const [chrome, setChrome] = useState(true);
  const [deep, setDeep] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const view = useRef<View>(HOME), box = useRef<[number, number, number, number]>([0, 0, 0, 0]); // photo w, h, fitted w, h
  const photo = () => stage.current?.querySelector<HTMLElement>(".slide.here .photo") ?? null;

  useLayoutEffect(() => { const o = new ResizeObserver(() => { const el = stage.current; if (el) setSize({ w: el.clientWidth, h: el.clientHeight }); }); o.observe(stage.current!); setSize({ w: stage.current!.clientWidth, h: stage.current!.clientHeight }); return () => o.disconnect(); }, []);

  const place = useCallback((v: View, smooth = false) => {
    const [, , fw, fh] = box.current;
    view.current = v.s <= 1.001 ? HOME : clampView(v, fw, fh, size.w, size.h);
    const el = photo();
    if (el) { el.style.transition = smooth ? "transform .22s cubic-bezier(.22,.61,.36,1)" : "none"; el.style.transform = `translate(${view.current.x}px,${view.current.y}px) scale(${view.current.s})`; }
    setDeep(view.current.s > 1.3);
  }, [size.w, size.h]);
  useLayoutEffect(() => { place(HOME); }, [item?.id, size.w, size.h]);

  // ---- from the tile and back to it ----
  const entered = useRef(false);
  useLayoutEffect(() => {
    if (entered.current) return;
    entered.current = true;
    const from = grid.rectOf(index), el = stage.current;
    if (!from || !el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect(), k = Math.max(from.width / r.width, from.height / r.height);
    el.animate([{ transform: `translate(${from.x + from.width / 2 - r.x - r.width / 2}px,${from.y + from.height / 2 - r.y - r.height / 2}px) scale(${k})`, opacity: 0.4 }, { transform: "none", opacity: 1 }], { duration: 260, easing: "cubic-bezier(.22,.61,.36,1)" });
  }, []);
  const close = () => {
    if (leaving) return;
    look.set({ playing: false });
    grid.show(index);
    requestAnimationFrame(() => {
      const to = grid.rectOf(index), el = stage.current;
      if (!to || !el || matchMedia("(prefers-reduced-motion: reduce)").matches) return p.onClose();
      setLeaving(true);
      place(HOME);
      const r = el.getBoundingClientRect(), k = Math.max(to.width / r.width, to.height / r.height);
      const a = el.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${to.x + to.width / 2 - r.x - r.width / 2}px,${to.y + to.height / 2 - r.y - r.height / 2}px) scale(${k})`, opacity: 0 }], { duration: 220, easing: "cubic-bezier(.4,0,.2,1)", fill: "forwards" });
      a.onfinish = p.onClose;
    });
  };

  // ---- from one to the next ----
  const running = useRef<{ a: Animation; end: () => void } | null>(null);
  const step = useCallback((d: number, from = 0, fast = false) => {
    running.current?.a.cancel(); running.current?.end();
    const now = app.get().open ?? 0, n = app.get().shown.length;
    let to = now + d;
    if (to < 0 || to >= n) { if (!(look.get().playing && loop)) { track.current?.animate([{ transform: `translateX(${from}px)` }, { transform: "none" }], { duration: 200, easing: "ease-out" }); return; } to = (to + n) % n; }
    const end = () => { running.current = null; app.set({ open: to }); };
    const el = track.current;
    if (!el || (fast && matchMedia("(prefers-reduced-motion: reduce)").matches) || Math.abs(d) > 1 || to !== now + d || look.get().playing) return end();
    const a = el.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${-d * (size.w + 24)}px)` }], { duration: fast ? 170 : 240, easing: "cubic-bezier(.22,.61,.36,1)" });
    running.current = { a, end };
    a.onfinish = end;
  }, [size.w, loop]);

  // ---- slideshow ----
  useEffect(() => {
    if (!playing) return;
    setChrome(false);
    let lock: { release(): Promise<void> } | undefined;
    void (navigator as { wakeLock?: { request(k: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen").then((l) => (lock = l), () => {});
    return () => void lock?.release().catch(() => {});
  }, [playing]);
  useEffect(() => {
    if (!playing || !item) return;
    const wait = item.kind === "video" ? Math.max(seconds, Math.min(60, item.meta?.duration ?? seconds)) : seconds;
    const t = setTimeout(() => step(1), wait * 1000);
    return () => clearTimeout(t);
  }, [playing, item?.id, seconds, step]);

  // ---- fingers, mouse, wheel ----
  const sphere = useRef<Sphere | null>(null);
  const now = useRef({ place, step, width: size.w, onRoom: p.onRoom });
  now.current = { place, step, width: size.w, onRoom: p.onRoom };
  // Listens once: a finger already down must not be forgotten because the window changed under it.
  useEffect(() => {
    const place: typeof now.current.place = (v, smooth) => now.current.place(v, smooth), step: typeof now.current.step = (...a) => now.current.step(...a);
    const el = stage.current!;
    const down = new Map<number, { x: number; y: number }>();
    let start = { x: 0, y: 0, t: 0 }, axis: "" | "x" | "y" | "pan" | "pinch" = "", last = { x: 0, y: 0 }, spread = 0, tapAt = 0, tapTimer = 0, vx = 0;
    const mid = () => { const v = [...down.values()], r = el.getBoundingClientRect(); return { x: v.reduce((a, b) => a + b.x, 0) / v.length - r.x - r.width / 2, y: v.reduce((a, b) => a + b.y, 0) / v.length - r.y - r.height / 2 }; };
    const gap = () => { const [a, b] = [...down.values()]; return Math.hypot(a!.x - b!.x, a!.y - b!.y); };
    const most = () => mostZoom(box.current[0], box.current[2], devicePixelRatio || 1);
    const press = (e: PointerEvent) => {
      if (e.button || (e.target as Element).closest("button,input,.transport")) return;
      running.current?.a.finish();
      el.setPointerCapture(e.pointerId);
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size === 1) { start = { x: e.clientX, y: e.clientY, t: performance.now() }; last = mid(); axis = view.current.s > 1 ? "pan" : ""; vx = 0; } else { axis = "pinch"; spread = gap(); last = mid(); track.current!.style.transform = ""; }
    };
    const move = (e: PointerEvent) => {
      const was = down.get(e.pointerId);
      if (!was) return;
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (sphere.current) { if (down.size === 1) sphere.current.turn(e.clientX - was.x, e.clientY - was.y); else { const g = gap(); sphere.current.closer(g / spread); spread = g; } return; }
      const m = mid(), dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (axis === "pinch" && down.size > 1) {
        const g = gap(), v = zoomAt(view.current, Math.max(0.6, Math.min(most() * 1.2, (view.current.s * g) / spread)), last.x, last.y);
        spread = g;
        const n = { ...v, x: v.x + m.x - last.x, y: v.y + m.y - last.y };
        last = m;
        if (n.s < 1) { view.current = { s: n.s, x: 0, y: 0 }; const ph = photo(); if (ph) { ph.style.transition = "none"; ph.style.transform = `scale(${n.s})`; } } else place(n);
        return;
      }
      if (axis === "pan") { place({ ...view.current, x: view.current.x + m.x - last.x, y: view.current.y + m.y - last.y }); last = m; return; }
      if (!axis && Math.hypot(dx, dy) > 8) axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (axis === "x") { vx = 0.7 * (e.clientX - was.x) + 0.3 * vx; const at = app.get().open ?? 0, edge = (at === 0 && dx > 0) || (at === app.get().shown.length - 1 && dx < 0); track.current!.style.transform = `translateX(${edge ? dx * 0.3 : dx}px)`; }
      if (axis === "y") { const ph = photo(); if (ph) { ph.style.transition = "none"; ph.style.transform = `translateY(${dy * 0.55}px) scale(${1 - Math.min(0.12, Math.abs(dy) / 2600)})`; } }
    };
    const lift = (e: PointerEvent) => {
      if (!down.delete(e.pointerId)) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (axis === "pinch") { if (down.size === 1) { axis = "pan"; last = mid(); } else if (!down.size) place(view.current.s < 1 ? HOME : { ...view.current, s: Math.min(most(), view.current.s) }, true); return; }
      if (axis === "x") { track.current!.style.transform = ""; if (e.type !== "pointercancel" && (Math.abs(dx) > now.current.width * 0.28 || Math.abs(vx) > 5) && Math.sign(vx || dx) === Math.sign(dx)) step(dx < 0 ? 1 : -1, dx); else if (dx) track.current!.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 200, easing: "ease-out" }); }
      else if (axis === "pan") { if (!down.size) place(view.current.s < 1 ? HOME : { ...view.current, s: Math.min(most(), view.current.s) }, true); if (down.size || Math.hypot(dx, dy) > 9) { if (!down.size) axis = ""; return; } }
      if (axis === "y") { place(HOME, true); if (e.type !== "pointercancel" && Math.abs(dy) > 56) now.current.onRoom(dy > 0 ? "top" : "bottom"); }
      else if (axis !== "x" && Math.hypot(dx, dy) < 9 && performance.now() - start.t < 500 && e.type === "pointerup" && !sphere.current) {
        const clock = performance.now(), r = el.getBoundingClientRect(), px = e.clientX - r.x - r.width / 2, py = e.clientY - r.y - r.height / 2;
        clearTimeout(tapTimer);
        if (clock - tapAt < 300) { tapAt = 0; const s2 = doubleZoom(box.current[0], box.current[2], devicePixelRatio || 1); place(view.current.s > 1 ? HOME : zoomAt(HOME, s2, px, py), true); } else { tapAt = clock; tapTimer = window.setTimeout(() => { if (look.get().playing) look.set({ playing: false }); setChrome((c) => !c); }, e.pointerType === "mouse" ? 220 : 240); }
      }
      axis = "";
    };
    let turned = 0;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (sphere.current) return sphere.current.closer(Math.exp(-e.deltaY / 400));
      const r = el.getBoundingClientRect(), px = e.clientX - r.x - r.width / 2, py = e.clientY - r.y - r.height / 2;
      if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.5 && view.current.s === 1) { const clock = performance.now(); if (Math.abs(e.deltaX) > 24 && clock - turned > 420) { turned = clock; step(e.deltaX > 0 ? 1 : -1); } return; }
      if (view.current.s > 1 && !e.ctrlKey && (e.deltaX || !Number.isInteger(e.deltaY))) return place({ ...view.current, x: view.current.x - e.deltaX, y: view.current.y - e.deltaY });
      place(zoomAt(view.current, Math.max(1, Math.min(most(), view.current.s * Math.exp(-e.deltaY / (e.ctrlKey ? 90 : 320)))), px, py));
    };
    const no = (e: Event) => e.preventDefault();
    el.addEventListener("pointerdown", press); el.addEventListener("pointermove", move); el.addEventListener("pointerup", lift); el.addEventListener("pointercancel", lift);
    el.addEventListener("wheel", wheel, { passive: false }); el.addEventListener("gesturestart", no); el.addEventListener("dragstart", no);
    return () => { clearTimeout(tapTimer); el.removeEventListener("pointerdown", press); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", lift); el.removeEventListener("pointercancel", lift); el.removeEventListener("wheel", wheel); el.removeEventListener("gesturestart", no); el.removeEventListener("dragstart", no); };
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (app.get().editing || (e.target as Element).closest?.("input,textarea,[role=dialog]")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const it = app.get().shown[app.get().open ?? -1];
      if (!it) return;
      const video = stage.current?.querySelector<HTMLVideoElement>(".slide.here video");
      const zoom = (f: number) => place(zoomAt(view.current, Math.max(1, Math.min(mostZoom(box.current[0], box.current[2], devicePixelRatio || 1), view.current.s * f)), 0, 0), true);
      switch (e.key) {
        case "ArrowLeft": case "PageUp": step(-1, 0, true); break;
        case "ArrowRight": case "PageDown": step(1, 0, true); break;
        case "Home": app.set({ open: 0 }); break;
        case "End": app.set({ open: app.get().shown.length - 1 }); break;
        case "Escape": if (app.get().room) return; if (look.get().playing) look.set({ playing: false }); else if (view.current.s > 1) place(HOME, true); else close(); break;
        case "ArrowDown": case "i": p.onRoom("top"); break;
        case "ArrowUp": p.onRoom("bottom"); break;
        case "f": favourite([it]); break;
        case "e": if (it.kind !== "video") app.set({ editing: it }); break;
        case "s": look.set({ playing: !look.get().playing }); break;
        case "+": case "=": zoom(1.5); break;
        case "-": zoom(1 / 1.5); break;
        case "0": place(HOME, true); break;
        case " ": if (video) { if (video.paused) void video.play(); else video.pause(); } else setChrome((c) => !c); break;
        default: return;
      }
      e.preventDefault(); e.stopPropagation();
    };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  });

  if (!item) return null;
  const near = [index - 1, index, index + 1].filter((i) => i >= 0 && i < shown.length);
  const at = taken(item), fav = !!s.marks.get(markKey(item))?.fav;
  return (
    <div class={`viewer ${chrome ? "" : "bare"} ${leaving ? "leaving" : ""} ${playing ? "playing" : ""}`} data-testid="viewer" role="region" aria-label={item.name}>
      <div class="stage" ref={stage}>
        <div class="track" ref={track}>
          {near.map((i) => (
            <SlideView key={shown[i]!.id} item={shown[i]!} here={i === index} offset={(i - index) * (size.w + 24)} W={size.w} H={size.h} deep={deep} playing={playing} seconds={seconds} chrome={chrome} autoplay={s.autoplay}
              onBox={(b) => { if (i === index) box.current = b; }} onSphere={(x) => { sphere.current = x; }} />
          ))}
        </div>
      </div>
      <div class="viewer-top">
        <IconButton icon="back" label="Back to the photos" onClick={close} testid="close-viewer" />
        <button type="button" class="viewer-name" onClick={() => p.onRoom("top")} aria-label="Details"><b>{fullDate(at)}</b><span>{clock(at)}</span></button>
        <IconButton icon="heart" label={fav ? "Remove from favourites" : "Add to favourites"} on={fav} fill={fav} onClick={() => favourite([item])} testid="viewer-heart" />
      </div>
      {index > 0 && <IconButton class="step prev" icon="back" label="Previous" onClick={() => step(-1)} />}
      {index < shown.length - 1 && <IconButton class="step nextone" icon="next" label="Next" onClick={() => step(1)} />}
      <div class="viewer-foot">
        {strip && shown.length > 1 && <Strip items={shown} index={index} onGo={(i) => app.set({ open: i })} />}
        <div class="viewer-bar">
          <IconButton icon="info" label="Details" on={s.room === "top"} onClick={() => p.onRoom("top")} testid="viewer-info" />
          <IconButton icon="slides" label="Slideshow" onClick={() => look.set({ playing: true })} testid="viewer-slides" />
          {item.kind !== "video" && <IconButton icon="edit" label="Edit" onClick={() => app.set({ editing: item })} testid="viewer-edit" />}
          <IconButton icon="settings" label="View options" on={s.room === "right"} onClick={() => p.onRoom("right")} />
          <IconButton icon="up" label="Everything you can do" on={s.room === "bottom"} onClick={() => p.onRoom("bottom")} testid="viewer-more" />
        </div>
      </div>
    </div>
  );
}

function SlideView(p: { item: Item; here: boolean; offset: number; W: number; H: number; deep: boolean; playing: boolean; seconds: number; chrome: boolean; autoplay: boolean; onBox: (b: [number, number, number, number]) => void; onSphere: (s: Sphere | null) => void }) {
  const { item } = p, m = useMedia(item, p.here, p.deep);
  const w = m.w || item.meta?.w || 1600, h = m.h || item.meta?.h || 1200;
  const [fw, fh] = fit(w, h, p.W, p.H);
  const [film, setFilm] = useState<string | null>(null);
  const [round, setRound] = useState(false);
  if (p.here) p.onBox([w, h, fw, fh]);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (!p.here) { setFilm(null); setRound(false); } }, [p.here]);
  useEffect(() => {
    if (!round || !p.here) return;
    let s: Sphere | null = null, on = true;
    void (async () => { const { Sphere } = await import("./sphere"); const b = await createImageBitmap(await item.file()); if (!on) return b.close(); s = new Sphere(canvas.current!, b); b.close(); p.onSphere(s); })().catch(trouble);
    const again = new ResizeObserver(() => s?.draw()); again.observe(canvas.current!);
    return () => { on = false; again.disconnect(); s?.end(); p.onSphere(null); };
  }, [round, p.here]);
  const live = async () => {
    if (film) return setFilm(null);
    const f = await (item.live ?? item).file();
    setFilm(URL.createObjectURL(item.live ? f : f.slice(item.meta!.motionAt!, undefined, "video/mp4")));
  };
  useEffect(() => () => { if (film) URL.revokeObjectURL(film); }, [film]);
  return (
    <div class={`slide ${p.here ? "here" : ""}`} style={{ transform: `translateX(${p.offset}px)` }} aria-hidden={!p.here}>
      {item.kind === "video" && p.here ? <Film item={item} poster={m.url} W={p.W} H={p.H} chrome={p.chrome} autoplay={p.autoplay} /> : (
        <div class="photo" style={{ width: `${fw}px`, height: `${fh}px`, marginLeft: `${-fw / 2}px`, marginTop: `${-fh / 2}px` }}>
          {m.url && !m.bad && <img src={m.url} alt={p.here ? item.name : ""} draggable={false} class={p.playing && p.here ? "drift" : ""} style={{ animationDuration: `${p.seconds + 0.5}s` }} onLoad={(e) => m.learn(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} onError={m.broken} data-testid={p.here ? "photo" : undefined} />}
          {film && <video src={film} autoplay playsInline onEnded={() => setFilm(null)} class="over" />}
        </div>
      )}
      {round && <canvas ref={canvas} class="sphere" data-testid="sphere" />}
      {m.bad && <div class="cannot"><b>{item.name}</b><span>{item.kind === "raw" ? "There is no preview inside this RAW file." : "This browser can't show this one."}</span></div>}
      {p.here && (item.meta?.sphere || isLive(item)) && (
        <div class="slide-tools">
          {item.meta?.sphere && <button type="button" class="chip" aria-pressed={round} onClick={() => setRound(!round)}>{round ? "Flat" : "Look around"}</button>}
          {isLive(item) && <button type="button" class="chip" aria-pressed={!!film} onClick={() => void live().catch(trouble)}><Icon name="live" size={18} />Live</button>}
        </div>
      )}
    </div>
  );
}

function Film(p: { item: Item; poster?: string; W: number; H: number; chrome: boolean; autoplay: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [url, setUrl] = useState<string>();
  const [t, setT] = useState({ at: 0, of: p.item.meta?.duration ?? 0, on: false, quiet: false });
  const [bad, setBad] = useState(false);
  useEffect(() => { let u = "", on = true; void p.item.file().then((f) => { if (on) setUrl((u = URL.createObjectURL(f))); }, trouble); return () => { on = false; if (u) URL.revokeObjectURL(u); }; }, [p.item]);
  const read = () => { const v = ref.current; if (v) setT({ at: v.currentTime, of: Number.isFinite(v.duration) ? v.duration : p.item.meta?.duration ?? 0, on: !v.paused, quiet: v.muted }); };
  useEffect(() => { if (!t.on) return; let f = 0; const loop = () => { read(); f = requestAnimationFrame(loop); }; f = requestAnimationFrame(loop); return () => cancelAnimationFrame(f); }, [t.on]);
  // Browsers let a video start by itself with sound only after a tap; if this one refuses, it starts silent.
  useEffect(() => { const v = ref.current; if (!v || !url || !p.autoplay) return; v.play().catch(() => { v.muted = true; return v.play(); }).catch(() => {}); }, [url]);
  return (
    <>
      <div class="photo film" style={{ width: `${p.W}px`, height: `${p.H}px`, marginLeft: `${-p.W / 2}px`, marginTop: `${-p.H / 2}px` }}>
        {url && <video ref={ref} src={url} poster={p.poster} playsInline preload="auto" onPlay={read} onPause={read} onLoadedMetadata={read} onVolumeChange={read} onSeeked={read} onError={() => setBad(true)} data-testid="film" />}
      </div>
      {bad ? <div class="cannot"><b>{p.item.name}</b><span>This browser can't play this video.</span></div> : (
        <div class="transport">
          <IconButton icon={t.on ? "pause" : "play"} fill={!t.on} label={t.on ? "Pause" : "Play"} onClick={() => { const v = ref.current!; if (v.paused) void v.play().catch(trouble); else v.pause(); }} testid="play" />
          <input type="range" min={0} max={t.of || 1} step="any" value={t.at} aria-label="Position" style={{ "--a": "0%", "--b": `${(t.at / (t.of || 1)) * 100}%` }} onInput={(e) => { ref.current!.currentTime = +e.currentTarget.value; read(); }} />
          <span>{length(t.at)}<i>{length(t.of)}</i></span>
          <IconButton icon={t.quiet ? "quiet" : "sound"} label={t.quiet ? "Sound on" : "Sound off"} onClick={() => { const v = ref.current!; v.muted = !v.muted; }} />
        </div>
      )}
    </>
  );
}

/** The photos either side, as a strip that follows. */
function Strip(p: { items: Item[]; index: number; onGo: (i: number) => void }) {
  const around = 24, W = 40, from = Math.max(0, p.index - around), to = Math.min(p.items.length, p.index + around + 1);
  const list = useMemo(() => p.items.slice(from, to), [p.items, from, to]);
  return (
    <div class="strip" aria-hidden="true">
      <div class="strip-in" style={{ transform: `translateX(${-p.index * W - W / 2}px)` }}>
        {list.map((it, k) => <Thumb key={it.id} item={it} x={(from + k) * W} here={from + k === p.index} onClick={() => p.onGo(from + k)} />)}
      </div>
    </div>
  );
}
function Thumb(p: { item: Item; x: number; here: boolean; onClick: () => void }) {
  const [url, setUrl] = useState(have(p.item, "small"));
  useEffect(() => { let on = true; picture(p.item, "small", 1).then((u) => { if (on) setUrl(u); }, () => {}); return () => { on = false; }; }, [p.item]);
  return <button type="button" tabIndex={-1} class={p.here ? "here" : ""} style={{ left: `${p.x}px` }} onClick={p.onClick}>{url && <img src={url} alt="" draggable={false} />}</button>;
}
