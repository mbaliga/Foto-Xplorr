import { render } from "preact";
import { App } from "./app/App";
import { addFiles, start, trouble } from "./app/state";
import "./styles.css";

render(<App />, document.getElementById("app")!);
void start().then(shared).catch(trouble);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register("./sw.js").then(() => navigator.serviceWorker.ready).then((r) => {
    // The large decoders are kept for offline use too, but only once nothing else needs the line.
    const saver = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!saver) setTimeout(() => r.active?.postMessage("fetch the rest"), 8000);
  }).catch(() => {});
}

/** Photos sent here from another app's share sheet wait in a cache for the page to pick up. */
async function shared(): Promise<void> {
  const n = Number(new URLSearchParams(location.search).get("shared"));
  if (!n) return;
  history.replaceState(null, "", location.pathname);
  const c = await caches.open("fotoz-shared"), files: File[] = [];
  for (const k of await c.keys()) { const r = await c.match(k); if (r) { const b = await r.blob(); files.push(new File([b], decodeURIComponent(new URL(k.url).searchParams.get("name") ?? "photo"), { type: b.type, lastModified: Date.now() })); } await c.delete(k); }
  if (files.length) await addFiles(files);
}
