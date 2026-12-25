/** What a file in the library turned out to be. */
export type Kind = "photo" | "raw" | "video";

export interface Exposure { fNumber?: number; seconds?: number; iso?: number; mm?: number; mm35?: number }

/** Everything read out of the file itself. Kept between visits, so a second visit reads nothing twice. */
export interface Meta {
  /** Upright size, after the camera's rotation note. 0 when unknown. */
  w: number;
  h: number;
  /** Date taken in ms. Only when the file, or its name, says so. */
  taken?: number;
  camera?: string;
  lens?: string;
  exposure?: Exposure;
  /** Latitude, longitude. */
  gps?: [number, number];
  /** Seconds, for videos. */
  duration?: number;
  animated?: boolean;
  /** A full 360 degree picture. */
  sphere?: boolean;
  /** A video kept inside the photo file (Motion Photo): where it starts. */
  motionAt?: number;
  /** The picture a RAW file carries: offset, length and the rotation to apply (EXIF 1 to 8). */
  preview?: [number, number, number];
  /** Set once the file's own notes were read, not only its picture. */
  read?: true;
  /** Average colour, 0xRRGGBB. */
  colour?: number;
}

export interface Item {
  /** Stable for a visit: source id + "/" + path. */
  id: string;
  name: string;
  /** Path inside its source, with "/" between folders. */
  path: string;
  /** Folder part of the path; "" at the top. */
  folder: string;
  size: number;
  modified: number;
  kind: Kind;
  ext: string;
  sourceId: string;
  /** Where the bytes come from. */
  file(): Promise<File>;
  meta?: Meta;
  /** The one that is shown stands for these too: the RAW beside a JPEG, the video of a Live Photo. */
  raw?: Item;
  live?: Item;
}

export type SourceKind = "folder" | "picked" | "kept";

export interface Source {
  id: string;
  kind: SourceKind;
  name: string;
  /** Present for an opened folder and for the kept copy. */
  dir?: FileSystemDirectoryHandle;
}

/** What a person adds: kept in this browser, never written into the photo. */
export interface Mark { fav?: boolean; tags?: string[]; note?: string; /** Date to keep after a rename that reset the file's own. */ taken?: number }
