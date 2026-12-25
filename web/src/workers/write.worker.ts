/** Writes a file in the browser's own storage where the page itself may not. */
interface Sync { truncate(n: number): void; write(b: Uint8Array, o: { at: number }): number; flush(): void; close(): void }
self.onmessage = async (e: MessageEvent<{ id: number; handle: FileSystemFileHandle; blob: Blob }>) => {
  const { id, handle, blob } = e.data;
  try {
    const out = await (handle as unknown as { createSyncAccessHandle(): Promise<Sync> }).createSyncAccessHandle();
    try {
      out.truncate(0);
      for (let p = 0; p < blob.size; ) {
        const b = new Uint8Array(await blob.slice(p, p + 4 * 1024 * 1024).arrayBuffer());
        const n = out.write(b, { at: p });
        if (!n) throw new Error("no room left");
        p += n;
      }
      out.flush();
    } finally { out.close(); }
    self.postMessage({ id });
  } catch (err) { self.postMessage({ id, error: String(err) }); }
};
