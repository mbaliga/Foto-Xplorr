import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { label, parse } from "../core/search";
import { monthYear, shortMonthYear } from "../core/dates";
import { count } from "../core/format";
import { useStore } from "../core/store";
import { grid, Grid, readout } from "../grid/Grid";
import { LAST_RUNG, RUNG_NAMES } from "../grid/layout";
import { Actions } from "../rooms/Actions";
import { AlbumInfo, albumName, PhotoInfo } from "../rooms/Info";
import { Rail } from "../rooms/Rail";
import { ViewOptions } from "../rooms/View";
import { homeOf, originals, canShare, share, toBin } from "../ops/run";
import { layer } from "../ui/back";
import { Icon } from "../ui/icons";
import { IconButton } from "../ui/parts";
import { Viewer } from "../viewer/Viewer";
import { BinPage, LibraryPage, Welcome } from "./Pages";
import { addFiles, app, choose, chosenItems, favourite, markOf, prefer, say, search, showFolder, trouble, type Room, type State } from "./state";

type EditorType = typeof import("../editor/Editor").Editor;
const WIDE = 1000;

export function App() {
  const s = useStore(app, (x: State) => x);
  const [wide, setWide] = useState(innerWidth >= WIDE);
  const [Editor, setEditor] = useState<{ c: EditorType } | null>(null);
  const [searching, setSearching] = useState(false);
  const card = useRef<HTMLElement>(null), shell = useRef<HTMLDivElement>(null);
  const files = useRef<HTMLInputElement>(null), dir = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const tapped = useRef<{ x: number; y: number } | null>(null); // Chrome drops the click of a tap soon after a flick, so closing listens to the finger itself
  const viewing = s.open !== null && !!s.shown[s.open];
  const empty = s.ready && !s.files.length && !s.page;

  useEffect(() => { const r = () => setWide(innerWidth >= WIDE); addEventListener("resize", r); return () => removeEventListener("resize", r); }, []);
  useLayoutEffect(() => { document.documentElement.dataset.theme = s.theme; const dark = s.theme === "dark" || (s.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches); document.querySelector('meta[name="theme-color"]')?.setAttribute("content", viewing || dark ? "#0d0d10" : "#f7f5f9"); }, [s.theme, viewing]);
  useEffect(() => { if (s.editing) void import("../editor/Editor").then((m) => setEditor({ c: m.Editor }), trouble); }, [s.editing]);

  // Back closes what is on top. Told to the browser at once, so even a very quick Back closes the right thing.
  const layers = useRef<Record<string, () => void>>({});
  const hold = (name: string, on: boolean, shut: () => void) => { const l = layers.current; if (on && !l[name]) l[name] = layer(() => { delete l[name]; shut(); }); else if (!on && l[name]) { const f = l[name]; delete l[name]; f(); } };
  useLayoutEffect(() => { hold("page", !!s.page, () => app.set({ page: null })); }, [!!s.page]);
  useLayoutEffect(() => { hold("choosing", s.chosen.size > 0, () => choose([])); }, [s.chosen.size > 0]);
  useLayoutEffect(() => { hold("viewer", viewing, () => app.set({ open: null, room: null })); }, [viewing]);
  useLayoutEffect(() => { hold("room", !!s.room, () => app.set({ room: null })); }, [!!s.room]);
  useLayoutEffect(() => { hold("editor", !!s.editing, () => app.set({ editing: null })); }, [!!s.editing]);

  const room = (r: Room) => app.set({ room: app.get().room === r ? null : r });
  const shut = useCallback(() => app.set({ room: null }), []);
  const pickFiles = useCallback(() => { const i = files.current!; i.value = ""; i.click(); }, []);
  const hasDirInput = typeof HTMLInputElement !== "undefined" && "webkitdirectory" in HTMLInputElement.prototype;

  // ---- how tall the top and bottom rooms are, so the photos move exactly that far ----
  useLayoutEffect(() => {
    const el = shell.current!;
    const measure = () => { for (const r of ["top", "bottom"] as const) { const b = el.querySelector<HTMLElement>(`.room.${r} > .room-in`); if (b?.firstElementChild) el.style.setProperty(`--${r}`, `${Math.min((b.firstElementChild as HTMLElement).offsetHeight, innerHeight * (viewing ? 0.62 : 0.72))}px`); } };
    const o = new ResizeObserver(measure);
    for (const b of el.querySelectorAll(".room.top > .room-in > *, .room.bottom > .room-in > *")) o.observe(b);
    measure();
    addEventListener("resize", measure);
    return () => { o.disconnect(); removeEventListener("resize", measure); };
  });

  // ---- dragging the photos aside with a finger ----
  useEffect(() => {
    const el = card.current!, sh = shell.current!;
    let from: { x: number; y: number; t: number; id: number } | null = null, going = false, dx = 0;
    const width = () => Math.min(innerWidth - 72, 340);
    const down = (e: PointerEvent) => { if (e.pointerType !== "touch" || !e.isPrimary || app.get().open !== null || (e.target as Element).closest(".timeline,.pill,input,.disc")) { from = null; return; } from = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; going = false; dx = 0; };
    const move = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      if (el.querySelector("[data-pinching]")) { from = null; end(); return; }
      dx = e.clientX - from.x;
      if (!going) { if (Math.abs(dx) < 14 || Math.abs(dx) < Math.abs(e.clientY - from.y) * 1.6) return; if (app.get().chosen.size && app.get().room === null && performance.now() - from.t > 400) { from = null; return; } if (innerWidth >= WIDE && dx > 0 && !app.get().room) return; going = true; sh.dataset.dragging = "1"; }
      const now = app.get().room, base = now === "left" ? 1 : now === "right" ? -1 : 0;
      const p = Math.max(-1, Math.min(1, base + dx / width()));
      sh.style.setProperty("--drag", String(p)); sh.dataset.side = p > 0 ? "left" : "right";
    };
    const end = () => { delete sh.dataset.dragging; delete sh.dataset.side; sh.style.removeProperty("--drag"); };
    const up = (e: PointerEvent) => {
      if (!from || e.pointerId !== from.id) return;
      const quick = Math.abs(dx) > 34 && performance.now() - from.t < 260, far = Math.abs(dx) > width() * 0.32;
      from = null;
      if (!going) return;
      going = false;
      const now = app.get().room;
      if ((quick || far) && e.type !== "pointercancel") app.set({ room: now === "left" ? (dx < 0 ? null : "left") : now === "right" ? (dx > 0 ? null : "right") : dx > 0 ? "left" : "right" });
      end();
    };
    el.addEventListener("pointerdown", down); addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
    return () => { el.removeEventListener("pointerdown", down); removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); };
  }, []);

  // ---- photos from outside: drop, paste, "open with", a share ----
  useEffect(() => {
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const overed = (e: DragEvent) => { if (has(e)) { e.preventDefault(); setOver(true); } };
    const left = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const drop = (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); setOver(false); void takeDrop(e.dataTransfer!).catch(trouble); };
    const paste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length) void addFiles(f).catch(trouble); };
    addEventListener("dragover", overed); addEventListener("dragleave", left); addEventListener("drop", drop); addEventListener("paste", paste);
    window.launchQueue?.setConsumer((p) => { if (p.files?.length) void Promise.all(p.files.map((h) => h.getFile())).then((f) => addFiles(f)).catch(trouble); });
    return () => { removeEventListener("dragover", overed); removeEventListener("dragleave", left); removeEventListener("drop", drop); removeEventListener("paste", paste); };
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as Element;
      if (s.editing) return;
      if (t.closest?.("input:not([type=range]):not([type=checkbox]),textarea")) { if (e.key !== "Escape") return; (t as HTMLElement).blur(); if (searching) { setSearching(false); search(""); } else if (s.room) shut(); return; }
      const cmd = e.ctrlKey || e.metaKey;
      if (e.key === "Escape") { if (s.room) shut(); else if (viewing) return; else if (s.page) app.set({ page: null }); else if (s.chosen.size) choose([]); else if (s.query) search(""); else return; }
      else if (viewing) return;
      else if (cmd && e.key.toLowerCase() === "a") choose(app.get().shown.map((i) => i.id));
      else if ((cmd && e.key.toLowerCase() === "f") || e.key === "/") setSearching(true);
      else if (e.key === "+" || e.key === "=") grid.step(-1);
      else if (e.key === "-") grid.step(1);
      else if (cmd) return;
      else if (e.key === "Delete" || e.key === "Backspace") { const c = chosenItems(), h = homeOf(c); if (!c.length || !h) return; void toBin(c, h).catch(trouble); }
      else if (e.key === "i") room("top"); else if (e.key === "a") room("bottom"); else if (e.key === "v") room("right"); else if (e.key === "g" && !wide) room("left"); else return;
      e.preventDefault();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  useEffect(() => { if (s.chosen.size) setSearching(false); }, [s.chosen.size]);

  const state = s.room ?? "home";
  const inset = { top: s.busy ? 40 : 12, bottom: 92 };
  return (
    <div class={`shell ${wide ? "wide" : ""} ${viewing ? "viewing" : ""}`} data-room={state} ref={shell}>
      {!empty && (wide
        ? <aside class="pinned"><Rail wheel={false} open onDone={() => {}} onAdd={pickFiles} /></aside>
        : <aside class="room left" inert={s.room !== "left"} aria-label="Where to go"><Rail wheel open={s.room === "left"} onDone={shut} onAdd={pickFiles} /></aside>)}
      <section class="room top" inert={s.room !== "top"} aria-label="Details"><div class="room-in">{viewing ? <PhotoInfo item={s.shown[s.open!]!} /> : <AlbumInfo />}</div></section>
      <section class="room bottom" inert={s.room !== "bottom"} aria-label="Actions"><div class="room-in"><Actions onAdd={pickFiles} onClose={shut} /></div></section>
      <aside class="room right" inert={s.room !== "right"} aria-label="View options"><div class="room-in"><ViewOptions viewer={viewing} /></div></aside>

      <main class="card" ref={card}>
        <div class="card-in" inert={!!s.room && !viewing}>
          {!empty && <div class="photos" inert={viewing || !!s.page}>
            <Grid onOpen={(i) => app.set({ open: i, room: null })} quiet={viewing || !!s.page || !!s.room} inset={inset} />
            {s.ready && !s.shown.length && s.files.length > 0 && <div class="nothing"><b>{s.query ? "Nothing matches" : `No ${albumName(s).toLowerCase()} yet`}</b>{s.query && <button type="button" class="word" onClick={() => search("")}>Show everything</button>}</div>}
          </div>}
          {empty && <Welcome onAdd={pickFiles} onFolderInput={hasDirInput ? () => { dir.current!.value = ""; dir.current!.click(); } : null} />}
          {s.page === "library" && <LibraryPage onAdd={pickFiles} />}
          {s.page === "bin" && <BinPage />}
          {!empty && !viewing && !s.page && <Controls wide={wide} searching={searching} setSearching={setSearching} onRoom={room} />}
          {viewing && <Viewer onClose={() => app.set({ open: null, room: null })} onRoom={room} />}
        </div>
        {s.room && !viewing && <button type="button" class="shut" aria-label="Back to the photos" onClick={shut} data-testid="shut" onTouchStart={(e) => { tapped.current = e.touches.length === 1 ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null; }} onTouchEnd={(e) => { const a = tapped.current, b = e.changedTouches[0]; if (a && b && e.cancelable && Math.hypot(a.x - b.clientX, a.y - b.clientY) < 10) { e.preventDefault(); shut(); } }} />}
        {s.busy && <div class="shade" role="status"><span>{s.busy.label}</span><i><b style={{ width: s.busy.total ? `${(s.busy.done / s.busy.total) * 100}%` : "30%" }} class={s.busy.total ? "" : "unknown"} /></i><span>{s.busy.total ? (s.busy.total === 100 && /Zip|Lock/.test(s.busy.label) ? `${s.busy.done}%` : `${s.busy.done.toLocaleString()} of ${s.busy.total.toLocaleString()}`) : s.busy.done ? s.busy.done.toLocaleString() : ""}</span>{s.busy.stop && <button type="button" onClick={s.busy.stop}>Stop</button>}</div>}
      </main>

      {s.editing && Editor && <Editor.c item={s.editing} onClose={() => app.set({ editing: null })} />}
      <Toast />
      {over && <div class="drop-here">Drop to look at them</div>}
      {/* No `accept`: iPad greys out every file when a type on the list is one it doesn't know. What isn't a photo is left out afterwards. */}
      <input ref={files} type="file" multiple hidden data-testid="file-input" onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; if (f.length) void addFiles(f).catch(trouble); }} />
      <input ref={(el) => { dir.current = el; el?.setAttribute("webkitdirectory", ""); }} type="file" multiple hidden data-testid="folder-input" onChange={(e) => { const f = [...(e.currentTarget.files ?? [])]; if (f.length) void addFiles(f).catch(trouble); }} />
    </div>
  );
}

/** A dropped folder opens as a folder where the browser lets it; everywhere else its files are taken one by one. */
async function takeDrop(d: DataTransfer): Promise<void> {
  const items = [...d.items].filter((i) => i.kind === "file");
  const plain = [...d.files];
  if (items.length === 1 && items[0]!.getAsFileSystemHandle) { const h = await items[0]!.getAsFileSystemHandle!().catch(() => null); if (h?.kind === "directory") return showFolder(h as FileSystemDirectoryHandle); if (h?.kind === "file") { await addFiles([await (h as FileSystemFileHandle).getFile()]); return; } }
  const entries = items.map((i) => i.webkitGetAsEntry?.()).filter((x): x is FileSystemEntry => !!x);
  if (!entries.some((e) => e.isDirectory)) { await addFiles(plain); return; }
  const out: File[] = [], paths: string[] = [];
  const read = async (e: FileSystemEntry): Promise<void> => {
    if (e.isFile) { const f = await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no)); out.push(f); paths.push(e.fullPath); return; }
    const r = (e as FileSystemDirectoryEntry).createReader();
    for (;;) { const some = await new Promise<FileSystemEntry[]>((ok, no) => r.readEntries(ok, no)); if (!some.length) break; for (const x of some) await read(x); }
  };
  for (const e of entries) await read(e);
  await addFiles(out, paths);
}

function Controls(p: { wide: boolean; searching: boolean; setSearching: (v: boolean) => void; onRoom: (r: Room) => void }) {
  const s = useStore(app, (x: State) => x), r = useStore(readout, (x) => x);
  const input = useRef<HTMLInputElement>(null);
  const terms = parse(s.query), n = s.shown.length, dated = s.order === "newest" || s.order === "oldest";
  useLayoutEffect(() => { if (p.searching) input.current?.focus(); }, [p.searching]);
  const pull = useRef<number | null>(null);
  const drag = { onPointerDown: (e: PointerEvent) => { pull.current = e.clientY; }, onPointerUp: (e: PointerEvent) => { if (pull.current !== null && pull.current - e.clientY > 24) p.onRoom("bottom"); pull.current = null; } };
  if (s.chosen.size && !p.searching) {
    const items = chosenItems(), home = homeOf(items), fav = items.every((i) => markOf(i).fav);
    return (
      <div class="controls">
        <div class="pill choosing" {...drag} data-testid="selection">
          <IconButton icon="close" label="Choose nothing" onClick={() => choose([])} testid="clear" />
          <button type="button" class="pill-text" onClick={() => choose(s.chosen.size === n ? [] : s.shown.map((i) => i.id))} title="Choose all">{s.chosen.size.toLocaleString()} chosen</button>
          {typeof navigator.share === "function" && <IconButton icon="share" label="Share" onClick={() => void originals(items).then(async (o) => { if (!canShare(o.files)) say("These can't be shared from here. Try Save or Zip."); else if (!(await share(o.files))) say("Tap Share once more.", { label: "Share", run: () => void share(o.files) }); }).catch(trouble)} />}
          <IconButton icon="heart" label={fav ? "Not a favourite" : "Favourite"} fill={fav} onClick={() => favourite(items)} />
          {home && <IconButton icon="trash" label="Move to bin" onClick={() => void toBin(items, home).catch(trouble)} />}
          <IconButton icon="up" label="Everything you can do" onClick={() => p.onRoom("bottom")} testid="more" />
        </div>
      </div>
    );
  }
  const top = LAST_RUNG - (dated ? 0 : 1), rung = Math.min(s.rung, top);
  return (
    <div class={`controls ${p.searching || s.query ? "searching" : ""}`}>
      {!p.wide && !p.searching && <IconButton class="disc" icon="menu" label="Albums" onClick={() => p.onRoom("left")} testid="open-rail" />}
      {p.searching || s.query ? (
        <form class="pill find" onSubmit={(e) => { e.preventDefault(); input.current?.blur(); }} role="search">
          {terms.length > 0 && !(document.activeElement === input.current && p.searching) && <span class="found">{count(n, "photo")}</span>}
          <input ref={input} type="search" value={s.query} onInput={(e) => search(e.currentTarget.value)} onBlur={() => { if (!s.query) p.setSearching(false); }} placeholder="Name, date, camera, tag" aria-label="Search" enterkeyhint="search" data-testid="search" />
          <IconButton icon="close" label="Stop searching" onClick={() => { search(""); p.setSearching(false); }} />
        </form>
      ) : (
        <div class="pill" {...drag}>
          <button type="button" class="pill-text" onClick={() => p.onRoom("top")} data-testid="readout">
            {n ? <><b>{r.time !== null && rung < LAST_RUNG ? (innerWidth < 480 ? shortMonthYear : monthYear)(r.time) : albumName(s)}</b>{(n < 10000 || innerWidth >= 480 || rung === LAST_RUNG) && <span>{rung < LAST_RUNG && p.wide ? `${(r.index + 1).toLocaleString()} of ` : ""}{n.toLocaleString()}</span>}</> : <b>{albumName(s)}</b>}
          </button>
          {p.wide && <><IconButton icon="minus" label="Smaller" onClick={() => grid.step(1)} disabled={rung >= top} /><input class="ladder" type="range" min={0} max={top} value={top - rung} aria-label="Zoom" aria-valuetext={RUNG_NAMES[rung]} onInput={(e) => prefer({ rung: top - +e.currentTarget.value })} style={{ "--a": "0%", "--b": `${((top - rung) / top) * 100}%` }} data-testid="ladder" /><IconButton icon="plus" label="Larger" onClick={() => grid.step(-1)} disabled={rung <= 0} /></>}
          <IconButton icon="settings" label="View options" onClick={() => p.onRoom("right")} testid="open-view" />
          <IconButton icon="up" label="Actions" onClick={() => p.onRoom("bottom")} testid="open-actions" />
        </div>
      )}
      {!p.searching && !s.query && <IconButton class="disc" icon="search" label="Search" onClick={() => p.setSearching(true)} testid="open-search" />}
      {terms.length > 0 && p.searching && <div class="terms">{terms.map((t, i) => <span class="chip" key={i}>{label(t)}</span>)}<span class="found">{count(n, "photo")}</span></div>}
    </div>
  );
}

function Toast() {
  const note = useStore(app, (x: State) => x.note);
  useEffect(() => { if (!note) return; const t = setTimeout(() => app.set({ note: null }), note.act ? 9000 : 4200); return () => clearTimeout(t); }, [note]);
  if (!note) return null;
  return <div class="toast" role="status" key={note.id} data-testid="toast"><span>{note.text}</span>{note.act && <button type="button" onClick={() => { const f = note.act!.run; app.set({ note: null }); f(); }}>{note.act.label}</button>}<button type="button" class="ib" aria-label="Close" onClick={() => app.set({ note: null })}><Icon name="close" size={18} /></button></div>;
}
