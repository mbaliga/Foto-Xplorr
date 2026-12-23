declare module "libheif-js/wasm-bundle" {
  interface HeifImage {
    get_width(): number;
    get_height(): number;
    display(target: { data: Uint8ClampedArray; width: number; height: number }, cb: (r: unknown) => void): void;
  }
  const lib: { HeifDecoder: new () => { decode(b: Uint8Array): HeifImage[] } };
  export default lib;
}
interface FileSystemHandle {
  queryPermission?(o: { mode: "read" | "readwrite" }): Promise<PermissionState>;
  requestPermission?(o: { mode: "read" | "readwrite" }): Promise<PermissionState>;
}
interface FileSystemFileHandle { move?(dir: FileSystemDirectoryHandle, name: string): Promise<void> }
interface DataTransferItem { getAsFileSystemHandle?(): Promise<FileSystemHandle | null> }
interface Window {
  showDirectoryPicker?(o?: { id?: string; mode?: "read" | "readwrite" }): Promise<FileSystemDirectoryHandle>;
  launchQueue?: { setConsumer(cb: (p: { files?: FileSystemFileHandle[] }) => void): void };
}
