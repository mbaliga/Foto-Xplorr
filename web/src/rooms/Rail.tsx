import { useEffect, useLayoutEffect, useMemo, useRef } from "preact/hooks";
import { app, goTo, type State } from "../app/state";
import { folders, places, SMART, tagList } from "../core/albums";
import { useStore } from "../core/store";

interface Row { id: string; name: string; count: number; group: string }
const short = ([a, b]: [number, number]) => `${Math.abs(a).toFixed(1)}° ${a < 0 ? "S" : "N"} ${Math.abs(b).toFixed(1)}° ${b < 0 ? "W" : "E"}`;

/** Where to go, as a run of words. The one you are in is large and bright; on a phone the rest fade with distance from the middle, like a wheel. */
export function Rail(p: { wheel: boolean; open: boolean; onDone: () => void; onAdd: () => void }) {
  const s = useStore(app, (x: State) => x);
  const rows = useMemo<Row[]>(() => [
    ...SMART.map((a) => ({ id: a.id, name: a.name, count: s.items.reduce((n, i) => n + (a.has(i, s.marks) ? 1 : 0), 0), group: "smart", always: a.always })).filter((r) => r.count > 0 || r.always),
    ...folders(s.items).map((f) => ({ id: `folder:${f.path}`, name: f.name, count: f.count, group: "folder" })),
    ...tagList(s.items, s.marks).map((t) => ({ id: `tag:${t.name}`, name: `#${t.name}`, count: t.count, group: "tag" })),
    ...places(s.items).slice(0, 24).map((x) => ({ id: `place:${x.id}`, name: short(x.at), count: x.count, group: "place" })),
  ], [s.items, s.marks, s.version]);
  const list = useRef<HTMLDivElement>(null);
  const paint = () => {
    const el = list.current;
    if (!el || !p.wheel) return;
    const middle = el.scrollTop + el.clientHeight / 2;
    for (const w of el.querySelectorAll<HTMLElement>(".rail-word")) {
      const d = Math.min(1, Math.abs(w.offsetTop + w.offsetHeight / 2 - middle) / (el.clientHeight * 0.52));
      w.style.opacity = String(Math.max(0.12, 1 - d * 1.05));
    }
  };
  useLayoutEffect(paint);
  useEffect(() => { if (p.wheel && p.open) { const el = list.current, w = el?.querySelector<HTMLElement>(".rail-word.on"); if (el && w) el.scrollTop = w.offsetTop - el.clientHeight / 2 + w.offsetHeight / 2; paint(); } }, [p.open]);
  return (
    <nav class={`rail ${p.wheel ? "wheel" : ""}`} aria-label="Albums">
      <div class="rail-list" ref={list} onScroll={paint}>
        {rows.map((r, i) => (
          <button type="button" key={r.id} class={`rail-word ${s.album === r.id && !s.page ? "on" : ""} ${i && rows[i - 1]!.group !== r.group ? "gap" : ""}`} aria-current={s.album === r.id && !s.page ? "page" : undefined} onClick={() => { goTo(r.id); p.onDone(); }} data-album={r.id}>
            <span>{r.name}</span><i>{r.count.toLocaleString()}</i>
          </button>
        ))}
      </div>
      <div class="rail-foot">
        <button type="button" class="rail-word small" onClick={p.onAdd} data-testid="rail-add"><span>Add photos</span></button>
        <button type="button" class={`rail-word small ${s.page === "library" ? "on" : ""}`} onClick={() => { app.set({ page: "library" }); p.onDone(); }} data-testid="rail-library"><span>Library</span></button>
      </div>
    </nav>
  );
}
