import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { mayWrite, reread, say, taken, trouble } from "../app/state";
import { extOf, stemOf } from "../core/kinds";
import { makePicture, picture, writableTypes } from "../core/media";
import type { Item } from "../core/types";
import { binStamp, replaceFile } from "../fs/folder";
import { putBeside, canShare, homeOf, saveAll, share, type Outcome } from "../ops/run";
import { Icon } from "../ui/icons";
import { Hint, IconButton, Pick, Slider, Word } from "../ui/parts";
import { cropTo, dragCrop, flipRect, frameOf, outputSize, turnPoint, turnRect } from "./geometry";
import { isPlain, isUntouched, LOOKS, PLAIN, UNTOUCHED, WHOLE, type Drawing, type Recipe, type Rect, type Tone } from "./recipe";
import { draw, render } from "./render";

type Group = "crop" | "light" | "colour" | "looks" | "draw" | "save";
const LIGHT: [keyof Tone, string][] = [["exposure", "Exposure"], ["contrast", "Contrast"], ["highlights", "Highlights"], ["shadows", "Shadows"], ["whites", "Whites"], ["blacks", "Blacks"]];
const COLOUR: [keyof Tone, string][] = [["temperature", "Warmth"], ["tint", "Tint"], ["saturation", "Saturation"], ["vibrance", "Vibrance"]];
const DETAIL: [keyof Tone, string][] = [["sharpen", "Sharpen"], ["clarity", "Clarity"], ["vignette", "Vignette"]];
const SHAPES: [string, number | null][] = [["free", null], ["photo", 0], ["1:1", 1], ["4:3", 4 / 3], ["3:2", 3 / 2], ["16:9", 16 / 9]];
const INKS = ["#ffffff", "#141414", "#ff4b3e", "#ffb000", "#38c172", "#4aa3ff", "#cbb4ff"];

export function Editor(p: { item: Item; onClose: () => void }) {
  const { item } = p;
  const [base, setBase] = useState<ImageBitmap | null>(null);
  const [bad, setBad] = useState(false);
  const [past, setPast] = useState<Recipe[]>([UNTOUCHED]), [at, setAt] = useState(0);
  const [live, setLive] = useState<Recipe>(UNTOUCHED);
  const [group, setGroup] = useState<Group>("light");
  const [shape, setShape] = useState("free"), [upright, setUpright] = useState(false);
  const [before, setBefore] = useState(false), [asking, setAsking] = useState(false);
  const [tool, setTool] = useState<"pen" | "arrow" | "box" | "ring" | "text">("pen"), [ink, setInk] = useState(INKS[2]!), [thick, setThick] = useState(12);
  const canvas = useRef<HTMLCanvasElement>(null), over = useRef<HTMLCanvasElement>(null), stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [typing, setTyping] = useState<{ at: [number, number]; text: string } | null>(null);
  const r = live, dirty = !isUntouched(past[at]!) || !isUntouched(live);

  useEffect(() => {
    let on = true;
    picture(item, "big", 0).then(async (u) => { const b = await createImageBitmap(await (await fetch(u)).blob()); if (on) setBase(b); }).catch(() => on && setBad(true));
    return () => { on = false; };
  }, [item]);
  useLayoutEffect(() => { const o = new ResizeObserver(() => { const s = stage.current; if (s) setRoom({ w: s.clientWidth, h: s.clientHeight }); }); o.observe(stage.current!); return () => o.disconnect(); }, []);

  const timer = useRef(0);
  const commit = useCallback((n: Recipe) => { clearTimeout(timer.current); setPast((h) => [...h.slice(0, at + 1), n]); setAt(at + 1); setLive(n); }, [at]);
  /** While a slider moves the picture follows; a moment after it rests that becomes one step to undo. */
  const slide = (n: Recipe) => { setLive(n); clearTimeout(timer.current); timer.current = window.setTimeout(() => commit(n), 450); };
  const go = (d: number) => { clearTimeout(timer.current); const n = at + d; if (past[n]) { setAt(n); setLive(past[n]!); } };
  const tone = (k: keyof Tone, v: number) => slide({ ...r, tone: { ...r.tone, [k]: v } });

  // ---- drawing the picture ----
  const cropping = group === "crop";
  const [bw, bh] = base ? [base.width, base.height] : [4, 3];
  const crop = cropping || before ? WHOLE : r.crop;
  const [ow, oh] = outputSize(bw, bh, before ? { ...UNTOUCHED } : { ...r, crop });
  const k = room.w ? Math.min(room.w / ow, room.h / oh) : 1, vw = ow * k, vh = oh * k;
  const dpr = Math.min(2, devicePixelRatio || 1);
  useEffect(() => {
    if (!base || !vw) return;
    const f = requestAnimationFrame(() => { render(base, bw, bh, before ? UNTOUCHED : { ...r, drawings: [] }, canvas.current!, Math.round(Math.max(vw, vh) * dpr), { whole: cropping && !before }); canvas.current!.dataset.drawn = String(+(canvas.current!.dataset.drawn ?? 0) + 1); });
    return () => cancelAnimationFrame(f);
  }, [base, r.turn, r.flip, r.angle, r.tone, crop, before, vw, vh]);
  const [fw, fh] = frameOf(bw, bh, r);
  const [stroke, setStroke] = useState<Drawing | null>(null);
  useEffect(() => {
    const c = over.current;
    if (!c || !vw) return;
    c.width = Math.round(vw * dpr); c.height = Math.round(vh * dpr);
    if (before) return;
    const g = c.getContext("2d")!, sx = c.width / (fw * crop.w), sy = c.height / (fh * crop.h);
    g.setTransform(sx, 0, 0, sy, -crop.x * fw * sx, -crop.y * fh * sy);
    for (const d of [...r.drawings, ...(stroke ? [stroke] : [])]) draw(g, d, fw, fh);
  }, [r.drawings, stroke, crop, vw, vh, before, fw, fh]);

  // ---- hands on the picture ----
  const spot = (e: PointerEvent): [number, number] => { const b = over.current!.getBoundingClientRect(); return [crop.x + ((e.clientX - b.x) / b.width) * crop.w, crop.y + ((e.clientY - b.y) / b.height) * crop.h]; };
  const width = thick / 1000;
  const onDown = (e: PointerEvent) => {
    if (group !== "draw" || e.button) return;
    e.preventDefault();
    if (tool === "text") { if (typing) return finishText(); return setTyping({ at: spot(e), text: "" }); }
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const q = spot(e);
    setStroke(tool === "pen" ? { type: "pen", colour: ink, width, points: [q] } : { type: tool, colour: ink, width, from: q, to: q });
  };
  const onMove = (e: PointerEvent) => { if (!stroke) return; const q = spot(e); setStroke(stroke.type === "pen" ? { ...stroke, points: [...stroke.points, q] } : stroke.type === "text" ? stroke : { ...stroke, to: q }); };
  const onUp = () => { if (!stroke) return; const s = stroke; setStroke(null); if (s.type !== "pen" && s.type !== "text" && Math.hypot((s.to[0] - s.from[0]) * fw, (s.to[1] - s.from[1]) * fh) < 4) return; commit({ ...r, drawings: [...r.drawings, s] }); };
  const textSize = 0.02 + thick / 400;
  const finishText = () => { if (typing?.text.trim()) commit({ ...r, drawings: [...r.drawings, { type: "text", colour: ink, size: textSize, at: typing.at, text: typing.text }] }); setTyping(null); };

  const ratio = shape === "free" ? null : shape === "photo" ? fw / fh : (SHAPES.find((x) => x[0] === shape)![1]! ** (upright ? -1 : 1));
  const grab = (handle: string) => (e: PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    const from = r.crop, x = e.clientX, y = e.clientY, el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    let last = from;
    const move = (m: PointerEvent) => { last = dragCrop(from, handle, (m.clientX - x) / vw, (m.clientY - y) / vh, ratio, fw, fh); setLive({ ...r, crop: last }); };
    const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); if (last !== from) commit({ ...r, crop: last }); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  };
  const turn = () => commit({ ...r, turn: ((r.turn + (r.flip ? 3 : 1)) % 4) as Recipe["turn"], crop: turnRect(r.crop), drawings: r.drawings.map((d) => mapDrawing(d, turnPoint)) });
  const flip = () => commit({ ...r, flip: !r.flip, angle: -r.angle, crop: flipRect(r.crop), drawings: r.drawings.map((d) => mapDrawing(d, ([x, y]) => [1 - x, y])) });

  const leave = () => { if (dirty) setAsking(true); else p.onClose(); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.("input:not([type=range]),textarea")) { if (e.key === "Escape") { e.stopPropagation(); setTyping(null); } return; }
      const z = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z";
      if (z) go(e.shiftKey ? 1 : -1); else if ((e.ctrlKey || e.metaKey) && e.key === "y") go(1); else if (e.key === "Escape") { if (asking) setAsking(false); else leave(); } else if (e.key === "\\" && !e.repeat) setBefore(true); else return;
      e.preventDefault(); e.stopPropagation();
    };
    const up = (e: KeyboardEvent) => { if (e.key === "\\") setBefore(false); };
    addEventListener("keydown", key, true); addEventListener("keyup", up);
    return () => { removeEventListener("keydown", key, true); removeEventListener("keyup", up); };
  });

  const sliders = (list: [keyof Tone, string][]) => list.map(([key, name]) => {
    const one = key === "sharpen", most = key === "exposure" ? 2 : 1, v = r.tone[key];
    return <Slider key={key} label={name} min={one ? 0 : -100} max={100} value={Math.round((v / most) * 100)} show={`${v > 0 ? "+" : ""}${Math.round((v / most) * 100)}`} onInput={(n) => tone(key, (n / 100) * most)} onReset={() => tone(key, 0)} testid={`tone-${key}`} />;
  });

  return (
    <div class="editor" role="dialog" aria-label={`Edit ${item.name}`} data-testid="editor">
      <div class="editor-top">
        <IconButton icon="close" label="Close" onClick={leave} testid="editor-close" />
        <span class="spring" />
        <IconButton icon="undo" label="Undo" disabled={at === 0} onClick={() => go(-1)} testid="undo" />
        <IconButton icon="redo" label="Redo" disabled={at >= past.length - 1} onClick={() => go(1)} />
        <button type="button" class={`ib ${before ? "on" : ""}`} aria-label="Hold to see the original" title="Hold to see the original" disabled={!dirty} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setBefore(true); }} onPointerUp={() => setBefore(false)} onPointerCancel={() => setBefore(false)} onContextMenu={(e) => e.preventDefault()} data-testid="before"><Icon name="show" /></button>
        <span class="spring" />
        <Word strong disabled={!dirty} onClick={() => setGroup("save")} testid="editor-save">Save</Word>
      </div>
      <div class="editor-stage" ref={stage}>
        {bad && <div class="cannot"><b>{item.name}</b><span>This photo can't be edited here.</span></div>}
        <div class="easel" style={{ width: `${vw}px`, height: `${vh}px`, visibility: base ? "visible" : "hidden" }}>
          <canvas ref={canvas} data-testid="editor-canvas" />
          <canvas ref={over} class={`over ${group === "draw" ? "drawing" : ""}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} data-testid="editor-over" />
          {cropping && !before && <CropBox r={r.crop} w={vw} h={vh} grab={grab} />}
          {before && <span class="before-mark">Original</span>}
          {typing && <textarea class="type-here" autoFocus value={typing.text} rows={1} aria-label="Text" ref={(el) => { if (el && document.activeElement !== el) el.focus(); }} onInput={(e) => setTyping({ ...typing, text: e.currentTarget.value })} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); finishText(); } }} onBlur={finishText}
            style={{ left: `${((typing.at[0] - crop.x) / crop.w) * vw}px`, top: `${((typing.at[1] - crop.y) / crop.h) * vh}px`, color: ink, fontSize: `${(textSize * Math.min(fw, fh) * vw) / (fw * crop.w)}px` }} data-testid="type-here" />}
        </div>
      </div>
      <div class="editor-tools">
        {asking ? (
          <div class="ask" role="alertdialog" aria-label="Unsaved changes"><span>These changes aren't saved.</span><Word strong onClick={() => setAsking(false)}>Keep editing</Word><Word danger onClick={p.onClose} testid="throw-away">Throw them away</Word></div>
        ) : (
          <div class={`editor-panel ${group}`}>
            {group === "crop" && <>
              <div class="tool-row"><IconButton icon="turn" label="Turn right" onClick={turn} testid="turn" /><IconButton icon="flip" label="Flip" onClick={flip} testid="flip" />
                <Pick hide label="Shape" value={shape} options={SHAPES.map(([v]) => [v, v === "free" ? "Free" : v === "photo" ? "As the photo" : upright ? v.split(":").reverse().join(":") : v] as const)} onChange={(v) => { setShape(v); const n = SHAPES.find((x) => x[0] === v)![1]; if (n !== null) commit({ ...r, crop: cropTo(v === "photo" ? fw / fh : n ** (upright ? -1 : 1), r.crop, fw, fh) }); }} />
                {ratio !== null && shape !== "photo" && shape !== "1:1" && <button type="button" class="chip" onClick={() => { setUpright(!upright); commit({ ...r, crop: cropTo(SHAPES.find((x) => x[0] === shape)![1]! ** (upright ? 1 : -1), r.crop, fw, fh) }); }}>Upright</button>}
              </div>
              <Slider label="Straighten" min={-150} max={150} value={Math.round(r.angle * 10)} show={`${r.angle.toFixed(1)}°`} onInput={(n) => slide({ ...r, angle: n / 10 })} onReset={() => slide({ ...r, angle: 0 })} testid="straighten" />
            </>}
            {group === "light" && sliders(LIGHT)}
            {group === "colour" && sliders([...COLOUR, ...DETAIL])}
            {group === "looks" && <Looks base={base} now={r.tone} onPick={(t) => commit({ ...r, tone: { ...PLAIN, ...t } })} />}
            {group === "draw" && <>
              <div class="tool-row" role="group" aria-label="Draw with">{(["pen", "arrow", "box", "ring", "text"] as const).map((t) => <IconButton key={t} icon={t} label={{ pen: "Pen", arrow: "Arrow", box: "Box", ring: "Ring", text: "Text" }[t]} on={tool === t} onClick={() => { finishText(); setTool(t); }} testid={`draw-${t}`} />)}
                <span class="inks">{INKS.map((c, n) => <button type="button" key={c} class={ink === c ? "on" : ""} style={{ background: c }} aria-label={["White", "Black", "Red", "Amber", "Green", "Blue", "Violet"][n]} aria-pressed={ink === c} onPointerDown={(e) => e.preventDefault()} onClick={() => setInk(c)} />)}</span></div>
              <Slider label={tool === "text" ? "Size" : "Thickness"} min={3} max={40} value={thick} onInput={setThick} />
            </>}
            {group === "save" && base && <Save item={item} recipe={r} w={item.meta?.w || base.width} h={item.meta?.h || base.height} onDone={p.onClose} />}
          </div>
        )}
        <div class="editor-groups" role="tablist">{([["crop", "Crop"], ["light", "Light"], ["colour", "Colour"], ["looks", "Looks"], ["draw", "Draw"]] as const).map(([g, name]) => <button type="button" key={g} role="tab" aria-selected={group === g} class={group === g ? "on" : ""} onClick={() => { finishText(); setGroup(g); }} data-testid={`group-${g}`}>{name}</button>)}</div>
      </div>
    </div>
  );
}

function mapDrawing(d: Drawing, f: (p: [number, number]) => [number, number]): Drawing { return d.type === "pen" ? { ...d, points: d.points.map(f) } : d.type === "text" ? { ...d, at: f(d.at) } : { ...d, from: f(d.from), to: f(d.to) }; }

function CropBox(p: { r: Rect; w: number; h: number; grab: (h: string) => (e: PointerEvent) => void }) {
  const { r, w, h } = p;
  return (<>
    <div class="crop-dim"><i style={{ left: `${r.x * w}px`, top: `${r.y * h}px`, width: `${r.w * w}px`, height: `${r.h * h}px` }} /></div>
    <div class="crop" style={{ left: `${r.x * w}px`, top: `${r.y * h}px`, width: `${r.w * w}px`, height: `${r.h * h}px` }} onPointerDown={p.grab("move")} data-testid="crop">
      <i class="thirds" />
      {["n", "e", "s", "w", "nw", "ne", "se", "sw"].map((x) => <b key={x} class={x} onPointerDown={p.grab(x)} data-handle={x} />)}
    </div>
  </>);
}

function Looks(p: { base: ImageBitmap | null; now: Tone; onPick: (t: Partial<Tone>) => void }) {
  return <div class="looks">{LOOKS.map((l) => { const t = { ...PLAIN, ...l.tone }; const on = (Object.keys(PLAIN) as (keyof Tone)[]).every((k) => Math.abs(p.now[k] - t[k]) < 1e-6); return <button type="button" key={l.id} class={on ? "on" : ""} aria-pressed={on} onClick={() => p.onPick(l.tone)} data-testid={`look-${l.id}`}><LookPicture base={p.base} tone={t} />{l.name}</button>; })}</div>;
}
function LookPicture(p: { base: ImageBitmap | null; tone: Tone }) {
  const c = useRef<HTMLCanvasElement>(null);
  useEffect(() => { if (!p.base) return; const { width: w, height: h } = p.base, s = Math.min(w, h); render(p.base, w, h, { ...UNTOUCHED, crop: { x: (w - s) / 2 / w, y: (h - s) / 2 / h, w: s / w, h: s / h }, tone: p.tone }, c.current!, 144); }, [p.base]);
  return <canvas ref={c} />;
}

/** Saving a copy is the plain choice. Replacing is offered only in an opened folder, and the old photo goes to the bin there. */
function Save(p: { item: Item; recipe: Recipe; w: number; h: number; onDone: () => void }) {
  const { item } = p, own = item.ext === "png" ? "image/png" : item.ext === "webp" ? "image/webp" : "image/jpeg";
  const [types, setTypes] = useState<string[]>([]);
  const [type, setType] = useState(own), [edge, setEdge] = useState(0), [quality, setQuality] = useState(92), [facts, setFacts] = useState<"all" | "no place" | "none">("all");
  const [ready, setReady] = useState<Outcome | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { void writableTypes().then((t) => { setTypes(t); if (!t.includes(own)) setType("image/jpeg"); }); }, []);
  useEffect(() => setReady(null), [p.recipe, type, edge, quality, facts]);
  const home = homeOf([item]), [w, h] = outputSize(p.w, p.h, p.recipe, edge || Infinity);
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : type === "image/avif" ? "avif" : "jpg";
  const make = async (): Promise<Outcome> => {
    const m = await makePicture(item, { recipe: p.recipe, type, quality: quality / 100, edge: edge || undefined, facts, taken: taken(item) });
    const name = `${stemOf(item.name)} edited.${ext}`;
    return { files: [new File([m.blob], name, { type, lastModified: Date.now() })], from: [item], note: m.shrunk ? `This browser's limit made it smaller: ${m.w} × ${m.h}.` : undefined };
  };
  const run = (f: () => Promise<void>) => { setBusy(true); void f().catch(trouble).finally(() => setBusy(false)); };
  const same = extOf(item.name) === ext || (ext === "jpg" && item.ext === "jpeg");
  const replace = async () => {
    if (!home?.dir || !(await mayWrite(home))) return say("The browser didn't allow changes in that folder.");
    const o = await make();
    await replaceFile(home.dir, item.path, o.files[0]!, binStamp());
    await reread(home);
    say("Saved. The photo as it was is in the bin."); p.onDone();
  };
  const can = useMemo(() => (ready ? canShare(ready.files) : false), [ready]);
  return (
    <>
      {types.length > 1 && <Pick label="As" value={type} options={types.map((t) => [t, { "image/jpeg": "JPG", "image/png": "PNG", "image/webp": "WebP", "image/avif": "AVIF" }[t]!] as const)} onChange={setType} />}
      <Pick label="Longest side" value={edge} options={[[0, "Full"], [3000, "3000"], [2048, "2048"], [1280, "1280"]]} onChange={setEdge} />
      {type !== "image/png" && <Slider label="Quality" min={40} max={100} value={quality} onInput={setQuality} />}
      <Pick label="Details inside" value={facts} options={[["all", "Keep"], ["no place", "Without the place"], ["none", "None"]]} onChange={setFacts} />
      <div class="op-go">
        {ready ? <>{can && <Word strong onClick={() => void share(ready.files)}>Share</Word>}<Word strong={!can} onClick={() => { void saveAll(ready.files, ""); p.onDone(); }} testid="save-download">Download</Word>{ready.note && <span class="aside">{ready.note}</span>}</> : (
          <Word strong disabled={busy || (isUntouched(p.recipe) && isPlain(p.recipe.tone) && !edge)} testid="save-copy" onClick={() => run(async () => { const o = await make(); if (home) { await putBeside(o, home); if (o.note) say(o.note); p.onDone(); } else setReady(o); })}>{busy ? "Saving" : "Save a copy"}</Word>
        )}
        {home && same && item.kind === "photo" && !item.meta?.animated && !busy && <Word onClick={() => run(replace)} testid="save-replace">Replace</Word>}
        <span class="aside">{w} × {h}</span>
        <Hint text={home ? "A copy goes beside the photo, with “edited” in its name. Replace puts the photo as it was in Fotoz bin first, so it can be put back." : "The photo you opened isn't changed. The copy is yours to share or download."} />
      </div>
    </>
  );
}
