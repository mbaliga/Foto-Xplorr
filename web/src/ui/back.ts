/** The browser's Back (and the phone's back gesture) closes what is on top, one thing at a time. */
interface Layer { close: () => void }
const layers: Layer[] = [];
let ignoring = 0;

addEventListener("popstate", () => { if (ignoring) { ignoring--; return; } layers.pop()?.close(); });

/** Call when something opens; call what it returns when it closes by any other way. */
export function layer(close: () => void): () => void {
  const l: Layer = { close };
  layers.push(l);
  history.pushState({ fotoz: layers.length }, "");
  return () => { const i = layers.indexOf(l); if (i < 0) return; layers.splice(i, 1); ignoring++; history.back(); };
}
