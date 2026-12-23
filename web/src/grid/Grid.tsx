import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { app, chooseTo, prefer, taken, toggle, choose, favourite, type State } from "../app/state";
import { markKey } from "../core/albums";
import { dayLabel, monthKey, monthYear, startOfDay } from "../core/dates";
import { createStore, useStore } from "../core/store";
import type { Item } from "../core/types";
import { isLive } from "../core/albums";
import { layout, nearest, rowsIn, rungFor, LAST_RUNG, type Layout } from "./layout";
import { Tile } from "./Tile";
import { Timeline } from "./Timeline";
import { Years } from "./Years";

/** What the pill says: which photo is at the top, and when it was taken. */
export const readout = createStore<{ index: number; time: number | null }>({ index: 0, time: null });

export const grid = { step: (_: number) => {}, show: (_: number, _focus?: boolean) => {}, top: () => {}, rectOf: (_: number): DOMRect | null => null };

const pick = (s: State) => s;

export function Grid(p: { onOpen: (index: number) => void; quiet: boolean; inset: { top: number; bottom: number } }) {
  const s = useStore(app, pick);
  const { shown, rung, squares, chosen, version } = s;
  const scroller = useRef<HTMLDivElement>(null), field = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [range, setRange] = useState<[number, number]>([0, 40]);
  const [at, setAt] = useState(0);
  const [resting, setResting] = useState(true);
  const [current, setCurrent] = useState(0);
  const [moving, setMoving] = useState<string | null>(null);

  useLayoutEffect(() => {
    const el = scroller.current!;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const o = new ResizeObserver(read); o.observe(el);
    return () => o.disconnect();
  }, []);

  const dated = s.order === "newest" || s.order === "oldest";
  const wide = size.w >= 700, gutter = s.timeline && dated && wide ? 52 : 0, side = wide ? 20 : 0;
  const width = size.w - gutter - side;
  const times = useMemo(() => shown.map(taken), [shown, version]);
  const step = rungFor(dated ? rung : Math.min(rung, LAST_RUNG - 1), width, size.h, squares);
  const years = step.kind === "years";
  const l = useMemo<Layout>(() => layout({
    width, rung: step, top: p.inset.top,
    aspects: shown.map((i) => (i.meta?.h ? i.meta.w / i.meta.h : i.kind === "video" ? 16 / 9 : 4 / 3)),
    groups: dated ? times.map(step.group === "day" ? startOfDay : monthKey) : null,
  }), [shown, times, width, size.h, rung, squares, dated]);

  // ---- keeping the place ----
  const kept = useRef<{ id: string; dy: number } | null>(null);
  const before = useRef<{ l: Layout; shown: Item[]; years: boolean } | null>(null);
  const jump = useRef<number | null>(null);
  /** Held over several steps of the ladder, so going out and in again ends where it began; any scrolling by hand lets go. */
  const steady = useRef<{ id: string; dy: number; top: number } | null>(null);
  const look = useCallback(() => {
    const el = scroller.current!;
    const top = el.scrollTop;
    if (years) return;
    const [a, b] = rowsIn(l.rows, top - size.h * 0.8, top + size.h * 1.8);
    setRange((r) => (r[0] === a && r[1] === b ? r : [a, b]));
    const i = nearest(l, 0, top + p.inset.top + 4);
    if (i >= 0) { kept.current = top <= 4 ? null : { id: shown[i]!.id, dy: l.y[i]! - top }; setAt(i); readout.set({ index: i, time: dated ? times[i]! : null }); }
    else readout.set({ index: 0, time: null });
  }, [l, shown, times, size.h, years]);

  useLayoutEffect(() => {
    const el = scroller.current!, was = before.current;
    const changed = was && (was.l !== l || was.years !== years);
    const mid = pinchAt.current;
    let anchorIndex = -1, dy = 0;
    if (jump.current !== null) { anchorIndex = jump.current; dy = size.h * 0.22; jump.current = null; }
    else if (changed && !years && was) {
      const from = mid && !was.years ? nearest(was.l, mid.x, el.scrollTop + mid.y) : -1;
      const hold = from >= 0 ? { id: was.shown[from]!.id, dy: was.l.y[from]! - el.scrollTop } : steady.current ?? kept.current;
      if (hold) { anchorIndex = shown.findIndex((i) => i.id === hold.id); dy = hold.dy; steady.current = { ...hold, top: 0 }; }
    }
    if (anchorIndex >= 0 && l.rows.length) {
      const old = was && !was.years ? { l: was.l, shown: was.shown, top: el.scrollTop } : null;
      el.scrollTop = Math.max(0, l.y[anchorIndex]! - dy);
      if (steady.current) steady.current.top = el.scrollTop;
      if (old && old.l.rung !== l.rung && old.l.rung.name !== l.rung.name) fly.current = old;
    }
    if (years && was && !was.years) { const t = times[was.shown === shown ? nearest(was.l, 0, el.scrollTop + 40) : 0]; if (t) field.current?.querySelector(`[data-year="${new Date(t).getFullYear()}"]`)?.scrollIntoView(); }
    before.current = { l, shown, years };
    look();
  }, [l, years]);

  // Tiles travel from where they were on the old step of the ladder to where they are on the new one.
  const fly = useRef<{ l: Layout; shown: Item[]; top: number } | null>(null);
  useLayoutEffect(() => {
    const f = fly.current;
    if (!f) return;
    fly.current = null;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const was = new Map(f.shown.map((i, n) => [i.id, n])), top = scroller.current!.scrollTop;
    for (const el of field.current!.querySelectorAll<HTMLElement>(".tile")) {
      const n = +el.dataset.i!, o = was.get(shown[n]?.id ?? "");
      if (o === undefined) continue;
      const x = l.x[n]!, y = l.y[n]!, w = l.w[n]!, h = l.h[n]!, ox = f.l.x[o]!, oy = f.l.y[o]! - f.top + top;
      if (Math.abs(oy - top) > size.h * 3) continue;
      el.animate([{ transform: `translate(${ox}px,${oy}px) scale(${f.l.w[o]! / w},${f.l.h[o]! / h})` }, { transform: `translate(${x}px,${y}px)` }], { duration: 300, easing: "cubic-bezier(.4,0,.2,1)" });
    }
  });

  const idle = useRef(0);
  const onScroll = () => { look(); if (steady.current && Math.abs(steady.current.top - scroller.current!.scrollTop) > 2) steady.current = null; if (resting) setResting(false); clearTimeout(idle.current); idle.current = window.setTimeout(() => setResting(true), 900); };

  // ---- the ladder ----
  const pinchAt = useRef<{ x: number; y: number } | null>(null);
  const climb = useCallback((d: number, point?: { x: number; y: number }) => {
    const r = app.get().rung, next = Math.max(0, Math.min(LAST_RUNG - (dated ? 0 : 1), r + d));
    if (next === r) return;
    pinchAt.current = point ?? null;
    prefer({ rung: next });
    requestAnimationFrame(() => { pinchAt.current = null; });
  }, [dated]);
  useEffect(() => {
    grid.step = (d) => climb(d);
    grid.show = (i, focus) => {
      if (years) return;
      const el = scroller.current!, y = l.y[i], h = l.h[i];
      if (y === undefined) return;
      if (y < el.scrollTop + p.inset.top + 40 || y + h! > el.scrollTop + size.h - p.inset.bottom) el.scrollTop = Math.max(0, y - (size.h - Math.min(h!, size.h)) / 2);
      setCurrent(i);
      if (focus) requestAnimationFrame(() => field.current?.querySelector<HTMLElement>(`.tile[data-i="${i}"]`)?.focus({ preventScroll: true }));
    };
    grid.top = () => scroller.current?.scrollTo({ top: 0, behavior: "smooth" });
    grid.rectOf = (i) => field.current?.querySelector(`.tile[data-i="${i}"]`)?.getBoundingClientRect() ?? null;
  });

  useEffect(() => {
    const el = scroller.current!;
    let sum = 0, last = 0;
    const local = (x: number, y: number) => { const r = el.getBoundingClientRect(); return { x: x - r.left, y: y - r.top }; };
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      sum += Math.max(-40, Math.min(40, e.deltaY));
      const now = performance.now();
      if (Math.abs(sum) >= 32 && now - last > 170) { climb(sum > 0 ? 1 : -1, local(e.clientX, e.clientY)); sum = 0; last = now; }
    };
    // Two fingers: one step for every quarter's change in how far apart they are.
    const down = new Map<number, { x: number; y: number }>();
    let spread = 0;
    const gap = () => { const [a, b] = [...down.values()]; return Math.hypot(a!.x - b!.x, a!.y - b!.y); };
    const mid = () => { const [a, b] = [...down.values()]; return local((a!.x + b!.x) / 2, (a!.y + b!.y) / 2); };
    const press = (e: PointerEvent) => { if (e.pointerType !== "touch") return; down.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (down.size === 2) { spread = gap(); el.dataset.pinching = "1"; } };
    const move = (e: PointerEvent) => {
      if (!down.has(e.pointerId)) return;
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (down.size !== 2 || spread < 20) return;
      const r = gap() / spread;
      if (r > 1.25) { climb(-1, mid()); spread = gap(); } else if (r < 0.8) { climb(1, mid()); spread = gap(); }
    };
    const lift = (e: PointerEvent) => { down.delete(e.pointerId); if (down.size < 2) setTimeout(() => delete el.dataset.pinching, 60); };
    // Safari on a Mac tells a trackpad pinch this way instead of as a wheel.
    let scale = 1;
    const begin = (e: Event) => { e.preventDefault(); scale = 1; };
    const change = (e: Event) => { e.preventDefault(); if (down.size) return; const g = e as Event & { scale: number; clientX: number; clientY: number }; if (g.scale / scale > 1.25) { climb(-1, local(g.clientX, g.clientY)); scale = g.scale; } else if (g.scale / scale < 0.8) { climb(1, local(g.clientX, g.clientY)); scale = g.scale; } };
    // With two fingers down the page must not scroll as well.
    const still = (e: TouchEvent) => { if (e.touches.length > 1) e.preventDefault(); };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("pointerdown", press); addEventListener("pointermove", move); addEventListener("pointerup", lift); addEventListener("pointercancel", lift);
    el.addEventListener("gesturestart", begin); el.addEventListener("gesturechange", change);
    el.addEventListener("touchmove", still, { passive: false });
    return () => { el.removeEventListener("wheel", wheel); el.removeEventListener("pointerdown", press); removeEventListener("pointermove", move); removeEventListener("pointerup", lift); removeEventListener("pointercancel", lift); el.removeEventListener("gesturestart", begin); el.removeEventListener("gesturechange", change); el.removeEventListener("touchmove", still); };
  }, [climb]);

  // ---- opening and choosing ----
  const held = useRef<{ timer: number; i: number; x: number; y: number; on: boolean; sweep: Set<string> | null } | null>(null);
  const indexAt = (e: Event) => { const t = (e.target as Element).closest?.<HTMLElement>(".tile"); return t ? +t.dataset.i! : -1; };
  const onPointerDown = (e: PointerEvent) => {
    const i = indexAt(e);
    if (i < 0 || e.pointerType === "mouse") return;
    const h = (held.current = { timer: 0, i, x: e.clientX, y: e.clientY, on: false, sweep: null as Set<string> | null } as NonNullable<typeof held.current>);
    h.timer = window.setTimeout(() => { if (scroller.current!.dataset.pinching) return; h.on = true; h.sweep = new Set(app.get().chosen); toggle(shown[i]!); navigator.vibrate?.(12); }, 420);
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const h = held.current;
      if (!h) return;
      if (!h.on) { if (Math.hypot(e.clientX - h.x, e.clientY - h.y) > 9) { clearTimeout(h.timer); held.current = null; } return; }
      const t = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(".tile");
      if (t && h.sweep) { const to = +t.dataset.i!, c = new Set(h.sweep); for (let k = Math.min(h.i, to); k <= Math.max(h.i, to); k++) if (shown[k]) c.add(shown[k]!.id); choose(c); }
      const r = scroller.current!.getBoundingClientRect();
      if (e.clientY > r.bottom - 90) scroller.current!.scrollTop += 14; else if (e.clientY < r.top + 70) scroller.current!.scrollTop -= 14;
    };
    const up = () => { const h = held.current; if (h) { clearTimeout(h.timer); if (!h.on) held.current = null; } };
    const hold = (e: TouchEvent) => { if (held.current?.on) e.preventDefault(); };
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
    const el = scroller.current!;
    el.addEventListener("touchmove", hold, { passive: false });
    return () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); el.removeEventListener("touchmove", hold); };
  }, [shown]);
  const onClick = (e: MouseEvent) => {
    if (held.current?.on) { held.current = null; return; }
    const i = indexAt(e);
    if (i < 0) return;
    const it = shown[i]!;
    setCurrent(i);
    if (e.shiftKey) chooseTo(it);
    else if (chosen.size || e.ctrlKey || e.metaKey || (e.target as Element).closest("[data-pick]")) toggle(it);
    else p.onOpen(i);
  };
  const hover = useRef(0);
  const onOver = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || !s.autoplay) return;
    const i = indexAt(e), it = shown[i];
    clearTimeout(hover.current);
    if (!it || !(it.kind === "video" || isLive(it))) { if (moving) setMoving(null); return; }
    if (moving !== it.id) hover.current = window.setTimeout(() => setMoving(it.id), 260);
  };
  // Without a mouse: at the larger steps, the video nearest the middle plays once the scroll rests.
  useEffect(() => {
    if (!s.autoplay || !resting || years || rung > 1 || p.quiet || !matchMedia("(pointer: coarse)").matches) return;
    const top = scroller.current!.scrollTop, middle = top + size.h / 2;
    let best: string | null = null, far = size.h * 0.4;
    for (const r of l.rows.slice(range[0], range[1])) for (let i = r.start; i < r.end; i++) if (shown[i]?.kind === "video") { const d = Math.abs(l.y[i]! + l.h[i]! / 2 - middle); if (d < far) { far = d; best = shown[i]!.id; } }
    setMoving(best);
  }, [resting, l, s.autoplay, p.quiet]);
  useEffect(() => { if (p.quiet) setMoving(null); }, [p.quiet]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || years) return;
    const row = l.rows.findIndex((r) => current >= r.start && current < r.end);
    const go = (i: number) => { e.preventDefault(); const to = Math.max(0, Math.min(shown.length - 1, i)); if (e.shiftKey) { if (!chosen.size) toggle(shown[current]!); chooseTo(shown[to]!); } grid.show(to, true); };
    const vertical = (d: number) => { const r = l.rows[row + d]; if (!r) return; const x = l.x[current]! + l.w[current]! / 2; let i = r.start; while (i < r.end - 1 && l.x[i]! + l.w[i]! < x) i++; go(i); };
    switch (e.key) {
      case "ArrowLeft": return go(current - 1);
      case "ArrowRight": return go(current + 1);
      case "ArrowUp": return e.preventDefault(), vertical(-1);
      case "ArrowDown": return e.preventDefault(), vertical(1);
      case "Home": return go(0);
      case "End": return go(shown.length - 1);
      case "Enter": if (shown[current]) { e.preventDefault(); p.onOpen(current); } return;
      case " ": if (shown[current]) { e.preventDefault(); toggle(shown[current]!); } return;
      case "f": if (!e.ctrlKey && !e.metaKey && shown[current]) favourite(chosen.size ? shown.filter((i) => chosen.has(i.id)) : [shown[current]!]);
    }
  };

  const now = Date.now();
  const tiles = [];
  if (!years) {
    const big = Math.min(3, devicePixelRatio || 1);
    const [a, b] = [Math.min(range[0], l.rows.length), Math.min(range[1], l.rows.length)];
    for (const r of l.rows.slice(a, b)) for (let i = r.start; i < r.end; i++) {
      const it = shown[i];
      if (!it) continue;
      tiles.push(<Tile key={it.id} item={it} index={i} meta={it.meta} taken={times[i]!} x={l.x[i]!} y={l.y[i]!} w={l.w[i]!} h={l.h[i]!} tier={Math.max(l.w[i]!, l.h[i]!) * big > 760 ? "big" : "small"}
        chosen={chosen.has(it.id)} choosing={chosen.size > 0} fav={!!s.marks.get(markKey(it))?.fav} current={i === current} marks={l.w[i]! >= 54} moving={moving === it.id} />);
    }
  }
  const first = l.rows[range[0]]?.top ?? 0, last = l.rows[Math.min(range[1], l.rows.length) - 1]?.bottom ?? 0;
  return (
    <div class={`grid ${s.timeline && dated && !years ? "has-timeline" : ""}`}>
      <div class="scroller" ref={scroller} onScroll={onScroll} onKeyDown={onKeyDown} data-testid="grid" data-count={shown.length} data-rung={step.name} data-reading={s.reading || undefined}>
        {years ? (
          <div ref={field} class="years-field" style={{ paddingTop: `${p.inset.top}px`, paddingBottom: `${p.inset.bottom + 40}px` }}>
            <Years items={shown} times={times} version={version} likes={(i) => !!s.marks.get(markKey(i))?.fav} onMonth={(i) => { jump.current = i; prefer({ rung: 2 }); }} />
          </div>
        ) : (
          <div class={`field ${chosen.size ? "choosing" : ""}`} ref={field} style={{ height: `${l.height + p.inset.bottom}px`, width: `${width}px`, marginLeft: `${side}px` }} onFocusIn={(e) => { const i = indexAt(e); if (i >= 0) setCurrent(i); }} onPointerDown={onPointerDown} onClick={onClick} onPointerOver={onOver} onPointerLeave={() => { clearTimeout(hover.current); setMoving(null); }} onContextMenu={(e) => { if (held.current) e.preventDefault(); }}>
            {l.headings.filter((h) => h.y > first - 200 && h.y < last + 200).map((h) => (
              <h2 key={`${h.index}-${h.month}`} class={h.month ? "month-head" : "day-head"} style={{ transform: `translate(${h.x}px,${h.y}px)`, width: `${h.w}px` }}>{h.month ? monthYear(times[h.index]!) : dayLabel(times[h.index]!, now)}</h2>
            ))}
            {tiles}
          </div>
        )}
      </div>
      {s.timeline && dated && !years && size.h > 200 && <Timeline times={times} height={size.h - p.inset.bottom + 40} at={at} resting={resting} onGo={(i) => { const el = scroller.current!; el.scrollTop = i === 0 ? 0 : l.y[i]! - p.inset.top - 40; }} />}
    </div>
  );
}
