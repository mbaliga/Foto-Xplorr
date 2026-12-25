import { useEffect, useState } from "preact/hooks";
import { bytes, count } from "../core/format";
import { db } from "../core/db";
import { useStore } from "../core/store";
import { BIN, deleteForGood, listBin, restore, type Binned } from "../fs/folder";
import { Icon } from "../ui/icons";
import { Hint, IconButton, Pick, Word } from "../ui/parts";
import { app, canKeep, canOpenFolder, close, forgetKept, keepCopy, mayWrite, openFolder, prefer, reopen, reread, say, trouble, type State } from "./state";

/** Pages take the place the photos were in; they aren't rooms and aren't dialogs. */
function Page(p: { title: string; children: preact.ComponentChildren; testid: string }) {
  return (
    <div class="page" data-testid={p.testid}>
      <div class="page-in">
        <header><IconButton icon="back" label="Back to the photos" onClick={() => app.set({ page: null })} /><h1>{p.title}</h1></header>
        {p.children}
      </div>
    </div>
  );
}

export function LibraryPage(p: { onAdd: () => void }) {
  const s = useStore(app, (x: State) => x);
  const [use, setUse] = useState<number | null>(null);
  useEffect(() => { void navigator.storage?.estimate?.().then((e) => setUse(e.usage ?? null), () => {}); }, [s.sources, s.busy]);
  const about = (id: string) => { const f = s.files.filter((x) => x.sourceId === id); return `${count(f.length, "file")}, ${bytes(f.reduce((n, x) => n + x.size, 0))}`; };
  return (
    <Page title="Library" testid="library">
      <section>
        {s.sources.map((x) => (
          <div class="source" key={x.id}>
            <b>{x.name}</b><span>{about(x.id)}</span>
            <em>{x.kind === "folder" ? "Remembered. The files stay where they are." : x.kind === "kept" ? "A copy kept in this browser." : "Only for now. Gone when this tab closes."}</em>
            <div class="inline">
              {x.kind === "folder" && <><Word onClick={() => void reread(x).catch(trouble)}>Look again</Word><Word onClick={() => app.set({ page: "bin" })}>Bin</Word><Word onClick={() => close(x.id)}>Close</Word></>}
              {x.kind === "picked" && <>{canKeep() && <Word onClick={() => void keepCopy()} testid="keep">Keep a copy here</Word>}<Hint text="Copies these files into this browser's own storage, on this device only, so they are here next time, offline too. Clearing the browser's data for this site removes the copy, never your own files. Some browsers, Safari among them, may clear it by themselves when a site isn't used for a while." /><Word onClick={() => close(x.id)}>Close</Word></>}
              {x.kind === "kept" && <Ask word="Remove this copy" sure="Remove it" onYes={() => void forgetKept()} />}
            </div>
          </div>
        ))}
        {s.waiting && <div class="source"><b>{s.waiting.name}</b><em>From last time. The browser wants a tap before it opens it again.</em><div class="inline"><Word strong onClick={() => void reopen()}>Open {s.waiting.name}</Word></div></div>}
        <div class="inline adds">{canOpenFolder() && <Word strong onClick={() => void openFolder()}>Open a folder</Word>}<Word strong={!canOpenFolder()} onClick={p.onAdd}>Add photos</Word></div>
      </section>
      <section>
        <Pick label="Light or dark" value={s.theme} options={[["system", "Automatic"], ["light", "Light"], ["dark", "Dark"]]} onChange={(theme) => prefer({ theme })} />
        <div class="field"><span class="field-name">Kept by the browser<Hint text="Small versions of the photos, so they show at once next time; what was read from them; your favourites, tags and notes; and the copy you kept, if any. All of it is on this device." /></span><span class="inline"><span>{use === null ? "" : bytes(use)}</span><Word onClick={() => void Promise.all([db.clear("thumbs"), db.clear("meta")]).then(() => say("Small versions cleared. They are made again as needed."))}>Clear small versions</Word></span></div>
      </section>
      <section class="about">
        <p>Fotoz works inside this page. Photos are never uploaded, and nothing is sent anywhere.</p>
        <p>By Madhav Baliga, <a href="https://asystemofcells.com" target="_blank" rel="noreferrer">A System of Cells</a>. <a href="./licences.txt" target="_blank">Licences</a></p>
      </section>
    </Page>
  );
}

function Ask(p: { word: string; sure: string; onYes: () => void }) {
  const [on, setOn] = useState(false);
  return on ? <span class="inline"><Word danger onClick={p.onYes}>{p.sure}</Word><Word onClick={() => setOn(false)}>Cancel</Word></span> : <Word onClick={() => setOn(true)}>{p.word}</Word>;
}

export function BinPage() {
  const s = useStore(app, (x: State) => x), home = s.sources.find((x) => x.dir);
  const [list, setList] = useState<Binned[] | null>(null);
  const load = () => void (home?.dir ? listBin(home.dir).then(setList, () => setList([])) : setList([]));
  useEffect(load, [home?.dir]);
  const act = async (what: Binned[], f: (b: Binned) => Promise<unknown>, done: string) => {
    if (!home?.dir || !(await mayWrite(home))) return say("The browser didn't allow changes in that folder.");
    let n = 0;
    try { for (const b of what) { await f(b); n++; } } finally { load(); await reread(home); app.set({ page: "bin" }); }
    say(`${count(n, "file")} ${done}.`);
  };
  const groups = [...new Set(list?.map((b) => b.stamp))];
  return (
    <Page title="Bin" testid="bin">
      {!list ? null : !list.length ? <p class="quiet-line">Empty.</p> : groups.map((g) => {
        const mine = list.filter((b) => b.stamp === g);
        return (
          <section key={g}>
            <div class="bin-head"><b>{g.replace(/\.\d\d$/, "").replace(/\./, ":")}</b><div class="inline"><Word onClick={() => void act(mine, (b) => restore(home!.dir!, b), "put back").catch(trouble)} testid="put-back">Put back</Word><Ask word="Delete for good" sure={`Delete ${count(mine.length, "file")} for good`} onYes={() => void act(mine, (b) => deleteForGood(home!.dir!, b), "deleted for good").catch(trouble)} /></div></div>
            <div class="bin-files">{mine.map((b) => <BinTile key={b.path} b={b} onBack={() => void act([b], (x) => restore(home!.dir!, x), "put back").catch(trouble)} />)}</div>
          </section>
        );
      })}
      {home && <p class="quiet-line">Deleted photos wait in “{BIN}” inside {home.name}. <Hint text="It is an ordinary folder, so they can also be found without Fotoz. Nothing is removed from it by itself." /></p>}
    </Page>
  );
}
function BinTile(p: { b: Binned; onBack: () => void }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => { let u = ""; void p.b.handle.getFile().then((f) => { if (/\.(jpe?g|png|gif|webp|avif|svg)$/i.test(f.name)) setUrl((u = URL.createObjectURL(f))); }, () => {}); return () => { if (u) URL.revokeObjectURL(u); }; }, [p.b]);
  return <button type="button" class="bin-tile" onClick={p.onBack} title={`Put back ${p.b.path}`} aria-label={`Put back ${p.b.path}`}>{url && <img src={url} alt="" />}<span class="path">{p.b.path}</span><Icon name="restore" size={18} /></button>;
}

/** Nothing here yet. */
export function Welcome(p: { onAdd: () => void; onFolderInput: (() => void) | null }) {
  const s = useStore(app, (x: State) => x);
  return (
    <div class="welcome" data-testid="welcome">
      <div class="welcome-in">
        <img src="./icon.svg" alt="" width={104} height={104} />
        <h1>Fotoz</h1>
        {s.waiting && <Word strong onClick={() => void reopen()} testid="reopen">Open {s.waiting.name} again</Word>}
        {canOpenFolder() ? <Word strong={!s.waiting} onClick={() => void openFolder()} testid="open-folder">Open a folder</Word> : <Word strong onClick={p.onAdd} testid="choose-files">Choose photos</Word>}
        {canOpenFolder() ? <Word onClick={p.onAdd} testid="choose-files">Choose photos</Word> : p.onFolderInput && <Word onClick={p.onFolderInput}>Choose a folder</Word>}
        <p>{matchMedia("(pointer: coarse)").matches ? "They stay on this device" : "or drop them here"}<Hint text="Fotoz works inside this page. Photos stay on this device; nothing is uploaded. An opened folder is remembered for next time. Chosen or dropped photos last until the tab is closed, unless you keep a copy." /></p>
      </div>
    </div>
  );
}
