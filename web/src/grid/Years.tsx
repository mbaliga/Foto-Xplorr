import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { count } from "../core/format";
import { monthYear, shortMonth } from "../core/dates";
import { have, picture } from "../core/media";
import type { Item } from "../core/types";

interface Month { time: number; first: number; items: Item[] }
interface Year { year: number; months: Month[]; count: number }

/** The far end of the ladder: each month a cell, every photo in it a grain of its own colour around one picture. */
export function Years(p: { items: Item[]; times: number[]; version: number; onMonth: (index: number) => void; likes: (i: Item) => boolean }) {
  const years = useMemo(() => {
    const out: Year[] = [];
    p.items.forEach((item, i) => {
      const d = new Date(p.times[i]!), y = d.getFullYear();
      let year = out.at(-1);
      if (year?.year !== y) out.push((year = { year: y, months: [], count: 0 }));
      let m = year.months.at(-1);
      if (!m || new Date(m.time).getMonth() !== d.getMonth()) year.months.push((m = { time: p.times[i]!, first: i, items: [] }));
      m.items.push(item); year.count++;
    });
    return out;
  }, [p.items, p.times]);
  const most = Math.max(1, ...years.flatMap((y) => y.months.map((m) => m.items.length)));
  return (
    <div class="years">
      {years.map((y) => (
        <section key={y.year} data-year={y.year}>
          <h2>{y.year}<span>{count(y.count, "photo")}</span></h2>
          <div class="months">{y.months.map((m) => <Cell key={m.first} month={m} most={most} version={p.version} likes={p.likes} onOpen={() => p.onMonth(m.first)} />)}</div>
        </section>
      ))}
    </div>
  );
}

function Cell(p: { month: Month; most: number; version: number; likes: (i: Item) => boolean; onOpen: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLButtonElement>(null);
  const [seen, setSeen] = useState(false);
  const { items } = p.month;
  const cover = items.find(p.likes) ?? items.find((i) => i.kind !== "video" && (i.meta?.w ?? 0) >= (i.meta?.h ?? 0)) ?? items[0]!;
  const [url, setUrl] = useState(have(cover, "small"));
  useEffect(() => { const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setSeen(true); o.disconnect(); } }, { rootMargin: "300px" }); o.observe(box.current!); return () => o.disconnect(); }, []);
  useEffect(() => { if (!seen) return; let on = true; picture(cover, "small", 0).then((u) => { if (on) setUrl(u); }, () => {}); return () => { on = false; }; }, [seen, cover]);
  // Area follows the number of photos, so a busy month looks busy.
  const size = 0.56 + 0.44 * Math.sqrt(items.length / p.most);
  useEffect(() => {
    const c = canvas.current;
    if (!c || !seen) return;
    const side = c.clientWidth, d = Math.min(3, devicePixelRatio || 1);
    c.width = c.height = Math.round(side * d);
    const g = c.getContext("2d")!;
    g.scale(d, d); g.translate(side / 2, side / 2);
    // Rings of grains packed round the picture, like cells round a vein. The outermost ring is spread evenly.
    const R = side / 2 - 1, r0 = R * 0.64, n = Math.min(items.length, 420);
    let grain = Math.min(5, (R - r0) / 2);
    const room = (q: number) => { let sum = 0; for (let r = r0 + q * 1.15; r + q <= R; r += q * 2.1) sum += Math.floor((2 * Math.PI * r) / (q * 2.15)); return sum; };
    while (grain > 1.1 && room(grain) < n) grain -= 0.1;
    for (let k = 0, r = r0 + grain * 1.15; k < n; r += grain * 2.1) {
      const most = Math.max(1, Math.floor((2 * Math.PI * r) / (grain * 2.15))), here = Math.min(most, n - k);
      for (let j = 0; j < here; j++, k++) {
        const a = -Math.PI / 2 + (j / Math.max(here, Math.min(most, 9))) * 2 * Math.PI, colour = items[Math.floor((k * items.length) / n)]!.meta?.colour;
        g.fillStyle = colour === undefined ? "rgba(140,135,150,.45)" : `#${colour.toString(16).padStart(6, "0")}`;
        g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, grain, 0, Math.PI * 2); g.fill();
      }
    }
  }, [seen, items, p.version, size]);
  return (
    <button type="button" class="month" ref={box} onClick={p.onOpen} aria-label={`${monthYear(p.month.time)}, ${count(items.length, "photo")}`}>
      <span class="cell" style={{ width: `${size * 100}%` }}><canvas ref={canvas} /><span class="nucleus">{url && <img src={url} alt="" draggable={false} />}</span></span>
      <span class="month-name">{shortMonth(p.month.time)}<span>{items.length.toLocaleString()}</span></span>
    </button>
  );
}
