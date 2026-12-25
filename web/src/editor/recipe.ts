/** An edit as data. Holds no pixels; the same recipe draws the preview and the saved file. */
export interface Tone {
  exposure: number; contrast: number; highlights: number; shadows: number; whites: number; blacks: number;
  temperature: number; tint: number; saturation: number; vibrance: number;
  sharpen: number; clarity: number; vignette: number;
  /** Lifts black and lowers white by this share: the Fade look. */
  fade: number;
}
export const PLAIN: Tone = {
  exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0, temperature: 0, tint: 0, saturation: 0, vibrance: 0, sharpen: 0,
  clarity: 0, vignette: 0, fade: 0,
};

/** Parts of the frame, 0 to 1. The frame is the picture after its quarter turns and flip. */
export interface Rect { x: number; y: number; w: number; h: number }
export const WHOLE: Rect = { x: 0, y: 0, w: 1, h: 1 };

export type Drawing =
  | { type: "pen"; colour: string; width: number; points: [number, number][] }
  | { type: "arrow" | "box" | "ring"; colour: string; width: number; from: [number, number]; to: [number, number] }
  | { type: "text"; colour: string; size: number; at: [number, number]; text: string };

export interface Recipe { turn: 0 | 1 | 2 | 3; flip: boolean; angle: number; crop: Rect; tone: Tone; drawings: Drawing[] }
export const UNTOUCHED: Recipe = { turn: 0, flip: false, angle: 0, crop: WHOLE, tone: PLAIN, drawings: [] };

export const isPlain = (t: Tone) => (Object.keys(PLAIN) as (keyof Tone)[]).every((k) => t[k] === 0);
export const isUntouched = (r: Recipe) => !r.turn && !r.flip && !r.angle && !r.drawings.length && isPlain(r.tone) && r.crop.x === 0 && r.crop.y === 0 && r.crop.w === 1 && r.crop.h === 1;

/** The same starting points as the Android editor (Preset.kt). */
export const LOOKS: { id: string; name: string; tone: Partial<Tone> }[] = [
  { id: "none", name: "As shot", tone: {} },
  { id: "vivid", name: "Vivid", tone: { contrast: 0.15, saturation: 0.2, vibrance: 0.2, clarity: 0.15 } },
  { id: "warm", name: "Warm", tone: { temperature: 0.3, tint: 0.04 } },
  { id: "cool", name: "Cool", tone: { temperature: -0.3, tint: -0.03 } },
  { id: "fade", name: "Fade", tone: { contrast: -0.1, saturation: -0.15, fade: 0.08 } },
  { id: "mono", name: "Mono", tone: { saturation: -1, contrast: 0.08, clarity: 0.1 } },
  { id: "portrait", name: "Portrait", tone: { highlights: -0.12, vibrance: 0.18, clarity: -0.08, temperature: 0.06 } },
];
