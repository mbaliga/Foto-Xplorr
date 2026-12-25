import { useEffect, useMemo, useState } from "preact/hooks";
import { app, choose, favourite, mark, markOf, rescan, say, subjects, taken, trouble, type State } from "../app/state";
import { bytes, count } from "../core/format";
import { folders, tagList } from "../core/albums";
import { makePicture, writableTypes } from "../core/media";
import { useStore } from "../core/store";
import type { Item } from "../core/types";
import { stemOf } from "../core/kinds";
import { withPartners } from "../core/pairs";
import { planNames, type Rules } from "../ops/rename";
import { canShare, clean, convert, homeOf, leaveOut, moveTo, originals, putBeside, renameInPlace, saveAll, share, toBin, toPdf, zip, type Outcome } from "../ops/run";
import { Icon } from "../ui/icons";
import { Hint, Pick, Slider, Switch, TextField, Word } from "../ui/parts";

/** The bottom room: what you can do with what is open or chosen. */
export function Actions(p: { onAdd: () => void; onClose: () => void }) {
  const s = useStore(app, (x: State) => x);
  const items = useMemo(() => subjects(), [s.open, s.chosen, s.shown]);
  const [out, setOut] = useState<Outcome | null>(null);
  const op = s.op, setOp = (o: string | null) => { setOut(null); app.set({ op: o }); };
  useEffect(() => { if (s.room !== "bottom" && !s.busy) { setOut(null); if (s.op) app.set({ op: null }); } }, [s.room]);
  const home = homeOf(items);

  if (out) return <Done out={out} home={home} onBack={() => { setOut(null); app.set({ op: null }); }} onDone={p.onClose} />;
  if (!items.length) return (
    <div class="acts" data-testid="actions">
      <Word strong onClick={() => { if (s.shown[0]) choose([s.shown[0].id]); p.onClose(); }} disabled={!s.shown.length}>Choose photos</Word>
      <Word onClick={() => choose(s.shown.map((i) => i.id))} disabled={!s.shown.length} aside={s.shown.length.toLocaleString()} testid="choose-all">Choose all</Word>
      <Word onClick={p.onAdd}>Add photos</Word>
      {s.sources.some((x) => x.dir) && <Word onClick={() => { p.onClose(); void rescan().catch(trouble); }}>Look for new photos</Word>}
      {s.sources.some((x) => x.dir) && <Word onClick={() => { app.set({ page: "bin", open: null }); p.onClose(); }}>Bin</Word>}
    </div>
  );
  if (op) {
    const props = { items, onOut: (o: Outcome | null) => { if (o) setOut(o); } };
    return (
      <div class="op" data-testid={`op-${op}`}>
        <button type="button" class="op-back" onClick={() => setOp(null)}><Icon name="back" size={20} />{NAMES[op]}<span class="aside">{count(items.length, "photo")}</span></button>
        {op === "convert" && <Convert {...props} />}
        {op === "pdf" && <Pdf {...props} />}
        {op === "zip" && <Zip {...props} />}
        {op === "clean" && <Clean {...props} />}
        {op === "rename" && <Rename {...props} home={home} onDone={p.onClose} />}
        {op === "tags" && <Tags items={items} />}
        {op === "move" && home && <Move items={items} onGo={(f) => { p.onClose(); void moveTo(items, f, home).catch(trouble); }} />}
      </div>
    );
  }
  const photos = items.some((i) => i.kind !== "video"), fav = items.every((i) => markOf(i).fav);
  return (
    <div class="acts" data-testid="actions">
      <Word strong onClick={() => void originals(items).then(async (o) => { if (!canShare(o.files) || !(await share(o.files))) setOut(o); }).catch(trouble)} testid="act-share">{typeof navigator.share === "function" ? "Share" : "Save"}</Word>
      <Word onClick={() => favourite(items)}>{fav ? "Not a favourite" : "Favourite"}</Word>
      {photos && items.length === 1 && <Word onClick={() => { p.onClose(); app.set({ editing: items[0]! }); }}>Edit</Word>}
      {photos && <Word onClick={() => setOp("convert")} testid="act-convert">Convert</Word>}
      {photos && <Word onClick={() => setOp("pdf")} testid="act-pdf">PDF</Word>}
      <Word onClick={() => setOp("zip")} testid="act-zip">Zip, with a password</Word>
      <Word onClick={() => setOp("clean")} testid="act-clean">Remove place and details</Word>
      <Word onClick={() => setOp("rename")} testid="act-rename">Rename</Word>
      <Word onClick={() => setOp("tags")} testid="act-tags">Tag</Word>
      {home && <Word onClick={() => setOp("move")} testid="act-move">Move</Word>}
      {home ? <Word danger onClick={() => { p.onClose(); void toBin(items, home).catch(trouble); }} testid="act-bin">Move to bin</Word> : <Word onClick={() => { p.onClose(); leaveOut(items); }}>Take out of view</Word>}
    </div>
  );
}
const NAMES: Record<string, string> = { convert: "Convert", pdf: "PDF", zip: "Zip", clean: "Remove place and details", rename: "Rename", tags: "Tags", move: "Move" };
type OpProps = { items: Item[]; onOut: (o: Outcome | null) => void };
const day = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const nameFor = (items: Item[]) => (items.length === 1 ? stemOf(items[0]!.name) : items.every((i) => i.folder && i.folder === items[0]!.folder) ? items[0]!.folder.split("/").pop()! : `Photos ${day()}`);
const SIZES = [[0, "Full"], [3000, "3000"], [2048, "2048"], [1280, "1280"]] as const;
const PRETTY: Record<string, string> = { "image/jpeg": "JPG", "image/png": "PNG", "image/webp": "WebP", "image/avif": "AVIF" };

function Convert(p: OpProps) {
  const [types, setTypes] = useState<string[]>(["image/jpeg", "image/png"]);
  const [type, setType] = useState("image/jpeg");
  const [quality, setQuality] = useState(86), [edge, setEdge] = useState(0), [facts, setFacts] = useState<"all" | "no place" | "none">("all");
  const [guess, setGuess] = useState("");
  useEffect(() => { void writableTypes().then(setTypes); }, []);
  const one = p.items.find((i) => i.kind !== "video");
  useEffect(() => {
    if (!one) return;
    const c = new AbortController();
    setGuess("");
    const t = setTimeout(() => makePicture(one, { type, quality: quality / 100, edge: edge || undefined, facts }, c.signal).then((m) => { if (!c.signal.aborted) setGuess(`${m.w} × ${m.h}, ${bytes(m.blob.size)}${p.items.length > 1 ? " for the first" : ""}`); }, () => {}), 260);
    return () => { clearTimeout(t); c.abort(); };
  }, [one, type, quality, edge, facts]);
  return (
    <>
      <Pick label="To" value={type} options={types.map((t) => [t, PRETTY[t]!] as const)} onChange={setType} />
      <Pick label="Longest side" value={edge} options={SIZES} onChange={setEdge} />
      {type !== "image/png" && <Slider label="Quality" min={40} max={100} value={quality} onInput={setQuality} />}
      <Pick label="Details inside" value={facts} options={[["all", "Keep"], ["no place", "Without the place"], ["none", "None"]]} onChange={setFacts} />
      <div class="op-go"><Word strong testid="go" onClick={() => void convert(p.items, { type, quality: quality / 100, edge: edge || undefined, facts }).then(p.onOut).catch(trouble)}>Convert to {PRETTY[type]}</Word><span class="aside" data-testid="guess">{guess}</span></div>
    </>
  );
}

function Pdf(p: OpProps) {
  const [paper, setPaper] = useState<"photo" | "a4" | "letter">(/^en-(US|CA)/.test(navigator.language) ? "letter" : "a4");
  const [margin, setMargin] = useState(0), [edge, setEdge] = useState(2400), [name, setName] = useState(nameFor(p.items));
  return (
    <>
      <Pick label="Page" value={paper} options={[["a4", "A4"], ["letter", "Letter"], ["photo", "Shape of each photo"]]} onChange={setPaper} />
      <Pick label="Edge" value={margin} options={[[0, "None"], [28, "1 cm"], [57, "2 cm"]]} onChange={setMargin} />
      <Pick label="Photos" value={edge} options={[[1600, "Small file"], [2400, "Good print"], [6000, "Best"]]} onChange={setEdge} />
      <TextField label="Name" value={name} onInput={setName} />
      <div class="op-go"><Word strong testid="go" onClick={() => void toPdf(p.items, { paper, margin, edge, quality: edge > 5000 ? 0.94 : 0.86, name: name.trim() || "Photos" }).then(p.onOut).catch(trouble)}>Make the PDF</Word><span class="aside">{count(p.items.filter((i) => i.kind !== "video").length, "page")}</span></div>
    </>
  );
}

function Zip(p: OpProps) {
  const [name, setName] = useState(nameFor(p.items)), [password, setPassword] = useState(""), [seen, setSeen] = useState(false), [hide, setHide] = useState(false), [inside, setInside] = useState<"as is" | "place" | "all">("as is");
  const files = withPartners(p.items);
  return (
    <>
      <TextField label="Name" value={name} onInput={setName} />
      <TextField label="Password" value={password} onInput={setPassword} type={seen ? "text" : "password"} autoComplete="new-password" placeholder="None" testid="zip-password" end={
        <><button type="button" class="ib" aria-label={seen ? "Hide the password" : "Show the password"} aria-pressed={seen} onClick={() => setSeen(!seen)}><Icon name="show" size={20} /></button>
          <Hint text="Locked with AES-256. 7-Zip, WinZip, Keka and most phone file apps can open it; the unzip built into some computers can't. Nobody can recover a forgotten password." /></>} />
      {password && <Switch label="Hide the file names too" on={hide} onChange={setHide} hint="A zip normally shows its file names to anyone, even when the photos are locked. This puts a zip inside the zip, so there is one more to open." />}
      <Pick label="Photos" value={inside} options={[["as is", "As they are"], ["place", "Without the place"], ["all", "Without any details"]]} onChange={setInside} />
      <div class="op-go"><Word strong testid="go" onClick={() => void zip(p.items, { name: name.trim() || "Photos", password: password || undefined, hideNames: hide, without: inside === "as is" ? undefined : inside }).then(p.onOut).catch(trouble)}>{password ? "Zip and lock" : "Zip"}</Word><span class="aside">{count(files.length, "file")}, {bytes(files.reduce((n, i) => n + i.size, 0))}</span></div>
    </>
  );
}

function Clean(p: OpProps) {
  const [how, setHow] = useState<"place" | "all">("place");
  const placed = p.items.filter((i) => i.meta?.gps).length;
  return (
    <>
      <Pick label="Take out" value={how} options={[["place", "The place"], ["all", "Everything"]]} onChange={setHow} />
      <div class="op-go"><Word strong testid="go" onClick={() => void clean(p.items, how).then(p.onOut).catch(trouble)}>Make clean copies</Word>
        <span class="aside">{placed ? `${placed} of ${p.items.length} say where they were taken` : "None of these say where they were taken"}</span>
        <Hint text="The picture itself isn't touched or made worse. Everything means camera, dates, notes and place; only how the photo is turned and its colours stay. HEIC and AVIF can't be cleaned as they are, so those come out as JPG." /></div>
    </>
  );
}

const TOKENS = [["{orig}", "Old name"], ["{yyyy}-{MM}-{dd}", "Date"], ["{HH}.{mm}", "Time"], ["{counter:3}", "Number"], ["{folder}", "Folder"], ["{camera}", "Camera"]] as const;
function Rename(p: OpProps & { home: ReturnType<typeof homeOf>; onDone: () => void }) {
  const [r, setR] = useState<Rules>({ pattern: p.items.length === 1 ? stemOf(p.items[0]!.name) : "{yyyy}-{MM}-{dd} {counter:3}", startAt: 1, find: "", replace: "", letters: "as is" });
  const change = (x: Partial<Rules>) => setR({ ...r, ...x });
  const s = app.get();
  // Names already in use where these files live; each folder is planned by itself.
  const names = useMemo(() => {
    const mine = new Set(withPartners(p.items)), out: string[] = [];
    const subjects = p.items.map((i) => ({ name: i.name, taken: taken(i), camera: i.meta?.camera, folder: i.folder || p.home?.name }));
    const whole = planNames(subjects, r, []);
    const by = new Map<string, number[]>();
    p.items.forEach((i, n) => { const k = p.home ? i.folder : ""; by.set(k, [...(by.get(k) ?? []), n]); });
    for (const [folder, list] of by) {
      const taken2 = p.home ? s.files.filter((f) => f.sourceId === p.home!.id && f.folder === folder && !mine.has(f)).map((f) => f.name) : [];
      // The number runs on over all of them, in the order shown.
      const planned = list.map((n) => planNames([subjects[n]!], { ...r, startAt: r.startAt + n }, [...taken2, ...list.filter((m) => out[m]).map((m) => out[m]!)])[0]!);
      list.forEach((n, k) => { let v = planned[k]!; const used = new Set([...taken2, ...list.map((m) => out[m]).filter(Boolean)].map((x) => x!.toLowerCase())); for (let q = 2; used.has(v.toLowerCase()); q++) v = `${stemOf(planned[k]!)} (${q})${planned[k]!.slice(stemOf(planned[k]!).length)}`; out[n] = v; });
    }
    return p.items.length ? out : whole;
  }, [p.items, r]);
  const changed = names.filter((n, i) => n !== p.items[i]!.name).length;
  const go = async () => {
    if (p.home) { p.onDone(); return renameInPlace(p.items, names, p.home); }
    const files = await Promise.all(p.items.map((i) => i.file()));
    p.onOut({ files: files.map((f, i) => new File([f], names[i]!, { type: f.type, lastModified: f.lastModified })), from: p.items, note: "These are copies with the new names. The files you chose aren't changed." });
  };
  return (
    <>
      <div class="wide-field">
        <TextField label="New name" value={r.pattern} onInput={(pattern) => change({ pattern })} testid="rename-pattern" end={<Hint text="Words in curly brackets are filled in for each photo. {counter:3} is a number with three digits. The part after the dot never changes, and no two files get the same name." />} />
        <div class="tags">{TOKENS.map(([t, n]) => <button type="button" class="chip" key={t} onClick={() => change({ pattern: `${r.pattern}${r.pattern && !/[\s_-]$/.test(r.pattern) ? " " : ""}${t}` })}>{n}</button>)}</div>
      </div>
      <div class="pair">
        <TextField label="Find" value={r.find ?? ""} onInput={(find) => change({ find })} />
        <TextField label="Replace with" value={r.replace ?? ""} onInput={(replace) => change({ replace })} />
      </div>
      {/\{counter/.test(r.pattern) && <TextField label="Count from" value={String(r.startAt)} type="number" onInput={(v) => change({ startAt: Math.max(0, Math.floor(+v || 0)) })} />}
      <Pick label="Letters" value={r.letters ?? "as is"} options={[["as is", "As typed"], ["lower", "small"], ["upper", "CAPITAL"]]} onChange={(letters) => change({ letters })} />
      <ol class="names" data-testid="rename-preview">{p.items.slice(0, 40).map((i, n) => <li key={i.id} class={names[n] === i.name ? "same" : ""}><span>{i.name}</span><b>{names[n]}</b></li>)}{p.items.length > 40 && <li class="same"><span>and {(p.items.length - 40).toLocaleString()} more</span></li>}</ol>
      <div class="op-go"><Word strong disabled={!changed} testid="go" onClick={() => void go().catch(trouble)}>{p.home ? `Rename ${changed.toLocaleString()}` : "Make renamed copies"}</Word></div>
    </>
  );
}

function Tags(p: { items: Item[] }) {
  const s = useStore(app, (x: State) => x);
  const [v, setV] = useState("");
  const list = tagList(s.items, s.marks);
  const on = (t: string) => p.items.every((i) => markOf(i).tags?.includes(t));
  const flip = (t: string) => { const off = on(t); mark(p.items, (m) => ({ ...m, tags: off ? m.tags?.filter((x) => x !== t) : [...new Set([...(m.tags ?? []), t])] })); };
  return (
    <div class="tags">
      {list.map((t) => <button type="button" key={t.name} class={`chip ${on(t.name) ? "on" : ""}`} aria-pressed={on(t.name)} onClick={() => flip(t.name)}>#{t.name}</button>)}
      <form onSubmit={(e) => { e.preventDefault(); const t = v.trim().replace(/^#/, ""); if (t && !on(t)) flip(t); setV(""); }}><input class="bare-input" value={v} onInput={(e) => setV(e.currentTarget.value)} placeholder="New tag" aria-label="New tag" enterkeyhint="done" data-testid="new-tag" /></form>
      <Hint text="Tags, notes and favourites are kept in this browser, not in the photos. They come back when the same photo is opened again here." />
    </div>
  );
}

function Move(p: { items: Item[]; onGo: (folder: string) => void }) {
  const s = app.get();
  const [v, setV] = useState("");
  return (
    <>
      <div class="acts">
        {folders(s.files.filter((f) => f.sourceId === p.items[0]!.sourceId)).map((f) => <Word key={f.path} onClick={() => p.onGo(f.path)} aside={f.count} disabled={p.items.every((i) => i.folder === f.path)}>{f.path.replaceAll("/", " / ")}</Word>)}
        {p.items.some((i) => i.folder) && <Word onClick={() => p.onGo("")}>Top of {s.sources.find((x) => x.id === p.items[0]!.sourceId)?.name}</Word>}
      </div>
      <form class="inline" onSubmit={(e) => { e.preventDefault(); const f = v.trim().replace(/[\\:*?"<>|]/g, "_").split("/").map((x) => x.replace(/^[. ]+|[. ]+$/g, "")).filter(Boolean).join("/"); if (f) p.onGo(f); }}>
        <TextField label="New folder" value={v} onInput={setV} testid="new-folder" /><Word type="submit" disabled={!v.trim()}>Move there</Word>
      </form>
    </>
  );
}

/** What was made, and where it can go. Sharing needs its own tap, because browsers only allow it right after one. */
function Done(p: { out: Outcome; home: ReturnType<typeof homeOf>; onBack: () => void; onDone: () => void }) {
  const { files } = p.out, total = files.reduce((n, f) => n + f.size, 0), shares = canShare(files);
  const beside = p.home && p.out.from.length;
  return (
    <div class="op" data-testid="done">
      <button type="button" class="op-back" onClick={p.onBack}><Icon name="back" size={20} />{files.length === 1 ? <span class="path">{files[0]!.name}</span> : count(files.length, "file")}<span class="aside">{bytes(total)}</span></button>
      {p.out.note && <p class="note-line" role="status">{p.out.note}</p>}
      <div class="acts">
        {shares && <Word strong onClick={() => void share(files)} testid="done-share">Share</Word>}
        <Word strong={!shares} onClick={() => void saveAll(files, `Photos ${day()}`).then(() => say(files.length > 1 ? "Saved as one zip." : "Saved.")).catch(trouble)} testid="done-save">{files.length > 1 ? "Save as one zip" : "Save"}</Word>
        {files.length > 1 && files.length <= 20 && <Word onClick={() => { files.forEach((f, i) => setTimeout(() => saveAll([f], ""), i * 350)); }}>Save each</Word>}
        {beside && <Word onClick={() => { p.onDone(); void putBeside(p.out, p.home!).catch(trouble); }} testid="done-folder">Put in {p.home!.name}</Word>}
      </div>
    </div>
  );
}
