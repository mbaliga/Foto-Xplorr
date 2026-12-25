/** The browser's Back (and the phone's back gesture) closes what is on top, one thing at a time. */
interface Layer { close: () => void }
const layers: Layer[] = [];
let ours = 0, owed = 0;

addEventListener("popstate", () => { if (ours) { ours--; return; } layers.pop()?.close(); });

/** Call when something opens; call what it returns when it closes by any other way. */
export function layer(close: () => void): () => void {
  const l: Layer = { close };
  layers.push(l);
  history.pushState({ fotoz: layers.length }, "");
  return () => {
    const i = layers.indexOf(l);
    if (i < 0) return;
    layers.splice(i, 1);
    // Two things that close together go back in one move: browsers may drop the second of two quick calls.
    if (!owed++) setTimeout(() => { ours++; history.go(-owed); owed = 0; });
  };
}
