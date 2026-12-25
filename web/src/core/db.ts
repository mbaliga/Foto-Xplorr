/** A small key-value wrapper over IndexedDB. Where a browser refuses it (some private windows), things last for the visit only. */
type Name = "meta" | "thumbs" | "marks" | "kv";
const NAMES: Name[] = ["meta", "thumbs", "marks", "kv"];
let opening: Promise<IDBDatabase | null> | null = null;
const memory = new Map<Name, Map<string, unknown>>(NAMES.map((n) => [n, new Map()]));

function open(): Promise<IDBDatabase | null> {
  return (opening ??= new Promise((done) => {
    try {
      const r = indexedDB.open("fotoz", 1);
      r.onupgradeneeded = () => { for (const n of NAMES) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n); };
      r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); done(r.result); };
      r.onerror = () => done(null);
      r.onblocked = () => done(null);
    } catch { done(null); }
  }));
}
async function run<T>(n: Name, mode: IDBTransactionMode, use: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  if (!db) return undefined;
  return new Promise((done, fail) => {
    const t = db.transaction(n, mode);
    const r = use(t.objectStore(n));
    if (mode === "readwrite") t.commit?.(); // sooner on the disk, should the page close now
    t.oncomplete = () => done(r ? r.result : undefined);
    t.onerror = t.onabort = () => fail(t.error ?? new Error("storage"));
  });
}
export const db = {
  async get<T>(n: Name, k: string): Promise<T | undefined> { try { return ((await run(n, "readonly", (s) => s.get(k))) ?? memory.get(n)!.get(k)) as T | undefined; } catch { return memory.get(n)!.get(k) as T | undefined; } },
  async put(n: Name, k: string, v: unknown): Promise<void> { try { if (await open()) { await run(n, "readwrite", (s) => void s.put(v, k)); return; } } catch { /* full, or not allowed */ } if (n !== "thumbs") memory.get(n)!.set(k, v); },
  async putAll(n: Name, entries: [string, unknown][]): Promise<void> { if (!entries.length) return; try { if (await open()) { await run(n, "readwrite", (s) => { for (const [k, v] of entries) s.put(v, k); }); return; } } catch { /* as above */ } for (const [k, v] of entries) memory.get(n)!.set(k, v); },
  async delete(n: Name, k: string): Promise<void> { memory.get(n)!.delete(k); try { await run(n, "readwrite", (s) => void s.delete(k)); } catch { /* nothing to delete */ } },
  async all<T>(n: Name): Promise<Map<string, T>> {
    const out = new Map(memory.get(n) as Map<string, T>);
    try {
      // Both in one go: something written between two would pair every later key with its neighbour's value.
      let keys: IDBRequest<IDBValidKey[]> | undefined;
      const values = await run(n, "readonly", (s) => { keys = s.getAllKeys(); return s.getAll(); });
      keys?.result.forEach((k, i) => out.set(String(k), values![i] as T));
    } catch { /* what memory holds */ }
    return out;
  },
  async clear(n: Name): Promise<void> { memory.get(n)!.clear(); try { await run(n, "readwrite", (s) => void s.clear()); } catch { /* already empty */ } },
};
