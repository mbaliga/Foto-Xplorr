import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { monthKey, monthYear, shortMonth } from "../core/dates";
import { bump, fallFor, MOST, peakFor, REST, thinned, type Stop } from "./bulge";

/** The months of the library down the right edge. Glide along it to go anywhere; the labels bend away from the finger. */
export function Timeline(p: { times: number[]; height: number; at: number; resting: boolean; onGo: (index: number) => void }) {
  const [hold, setHold] = useState<{ along: number; depth: number } | null>(null);
  const [hover, setHover] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const n = p.times.length, pad = 26, length = Math.max(1, p.height - pad * 2);
  const stops = useMemo(() => { const out: Stop[] = []; let last = NaN; p.times.forEach((t, index) => { const k = monthKey(t); if (k !== last) { out.push({ index, label: "", time: t }); last = k; } }); return out; }, [p.times]);
  const active = !!hold || hover;
  const labels = useMemo(() => {
    const many = stops.length > length / 26;
    let year = NaN;
    return thinned(stops, n, length, active ? 19 : 30).map((s) => { const y = new Date(s.time).getFullYear(), first = y !== year; year = y; return { ...s, label: first ? String(y) : many && !active ? "" : shortMonth(s.time), first }; });
  }, [stops, n, length, active]);
  const buzz = useRef(NaN);
  const go = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect(), along = Math.max(0, Math.min(length, e.clientY - r.top - pad)), index = Math.min(n - 1, Math.floor((along / length) * n));
    setHold({ along, depth: r.right - e.clientX });
    const m = monthKey(p.times[index]!);
    if (m !== buzz.current) { buzz.current = m; navigator.vibrate?.(4); }
    p.onGo(index);
  };
  useEffect(() => { if (!hold) return; const end = () => setHold(null); addEventListener("pointerup", end); addEventListener("pointercancel", end); return () => { removeEventListener("pointerup", end); removeEventListener("pointercancel", end); }; }, [!!hold]);
  if (n < 2 || stops.length < 1) return null;
  const now = ((p.at + 0.5) / n) * length, fall = fallFor(length), peak = hold ? peakFor(hold.depth) : 0;
  return (
    <div class={`timeline ${active ? "active" : ""} ${p.resting ? "resting" : ""}`} ref={box} role="slider" aria-label="Timeline" aria-orientation="vertical" aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={p.at} aria-valuetext={monthYear(p.times[Math.min(n - 1, p.at)]!)} tabIndex={0}
      onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); go(e); }} onPointerMove={(e) => { if (hold) go(e); }}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") setHover(true); }} onPointerLeave={() => setHover(false)}
      onKeyDown={(e) => {
        const cur = stops.findLastIndex((s) => s.index <= p.at), d = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        const to = e.key === "Home" ? stops[0] : e.key === "End" ? stops.at(-1) : d ? stops[Math.max(0, Math.min(stops.length - 1, cur + d))] : undefined;
        if (to) { e.preventDefault(); e.stopPropagation(); p.onGo(to.index); }
      }}>
      <div class="timeline-in" style={{ top: `${pad}px` }}>
        {labels.map((s) => {
          const b = hold ? bump(s.at - hold.along, fall) : 0;
          return s.label && <span key={s.index} class={s.first ? "year" : ""} style={{ transform: `translate(${-(b * peak)}px,${s.at}px) translateY(-50%) scale(${1 + (MOST - 1) * b})`, opacity: hold ? 0.55 + 0.45 * b : undefined }}>{s.label}</span>;
        })}
        <i class="timeline-now" style={{ transform: `translateY(${hold ? hold.along : now}px)` }} />
      </div>
      {hold && <div class="timeline-bubble" style={{ transform: `translate(${-(REST + peak + 40)}px,${Math.max(30, Math.min(p.height - 30, hold.along + pad))}px) translateY(-50%)` }}>{monthYear(p.times[Math.min(n - 1, Math.floor((hold.along / length) * n))]!)}</div>}
    </div>
  );
}
