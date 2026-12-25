/** Just enough of the File System Access API, in memory, with switches for the ways a real disk fails. */
export interface Faults { failWrite?: (name: string) => boolean; corrupt?: (name: string) => boolean; move?: "works" | "throws" | "vanishes"; ignoreCase?: boolean }
const err = (name: string) => Object.assign(new Error(name), { name });

export class FakeFile {
  readonly kind = "file"; modified = 1000;
  constructor(public name: string, public data: Uint8Array, public parent: FakeDir, private faults: Faults) {
    if (faults.move) (this as { move?: unknown }).move = async (dir: FakeDir, n: string) => {
      if (faults.move === "throws") throw err("NotAllowedError");
      if (faults.move === "vanishes") return;
      this.parent.map.delete(this.parent.key(this.name)); this.parent = dir; this.name = n; dir.map.set(dir.key(n), this);
    };
  }
  async getFile() { return new File([this.data as BlobPart], this.name, { lastModified: this.modified }); }
  async createWritable() {
    let next = new Uint8Array(0);
    return {
      write: async (b: Blob) => { if (this.faults.failWrite?.(this.name)) throw err("QuotaExceededError"); next = new Uint8Array(await b.arrayBuffer()); if (this.faults.corrupt?.(this.name) && next.length) next[next.length >> 1]! ^= 1; },
      close: async () => { this.data = next; this.modified = 2000; }, abort: async () => {},
    };
  }
}
export class FakeDir {
  readonly kind = "directory"; map = new Map<string, FakeFile | FakeDir>();
  constructor(public name = "", public faults: Faults = {}) {}
  key(n: string) { return this.faults.ignoreCase ? n.toLowerCase() : n; }
  async getFileHandle(n: string, o: { create?: boolean } = {}) {
    const h = this.map.get(this.key(n));
    if (h) { if (h.kind === "directory") throw err("TypeMismatchError"); return h; }
    if (!o.create) throw err("NotFoundError");
    const f = new FakeFile(n, new Uint8Array(0), this, this.faults); this.map.set(this.key(n), f); return f;
  }
  async getDirectoryHandle(n: string, o: { create?: boolean } = {}) {
    const h = this.map.get(this.key(n));
    if (h) { if (h.kind === "file") throw err("TypeMismatchError"); return h; }
    if (!o.create) throw err("NotFoundError");
    const d = new FakeDir(n, this.faults); this.map.set(this.key(n), d); return d;
  }
  async removeEntry(n: string) { const h = this.map.get(this.key(n)); if (!h) throw err("NotFoundError"); if (h.kind === "directory" && h.map.size) throw err("InvalidModificationError"); this.map.delete(this.key(n)); }
  async isSameEntry(o: unknown) { return o === this; }
  async *entries(): AsyncGenerator<[string, FakeFile | FakeDir]> { for (const h of [...this.map.values()]) yield [h.name, h]; }
  /** path -> text, for comparing whole disks. */
  dump(at = ""): Record<string, string> { const out: Record<string, string> = {}; for (const h of this.map.values()) if (h.kind === "file") out[at + h.name] = new TextDecoder().decode(h.data); else Object.assign(out, h.dump(`${at}${h.name}/`)); return out; }
  static of(files: Record<string, string>, faults: Faults = {}): FakeDir {
    const root = new FakeDir("", faults);
    for (const [p, text] of Object.entries(files)) { const parts = p.split("/"), name = parts.pop()!; let d = root; for (const x of parts) { let n = d.map.get(d.key(x)) as FakeDir | undefined; if (!n) d.map.set(d.key(x), (n = new FakeDir(x, faults))); d = n; } d.map.set(d.key(name), new FakeFile(name, new TextEncoder().encode(text), d, faults)); }
    return root;
  }
}
