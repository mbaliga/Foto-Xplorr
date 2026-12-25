/**
 * The date many cameras and apps put in a file's name, for files whose headers say nothing.
 * Same rules as Fotoz's DateInName (core/formats): a real calendar date from 1990 on, standing apart from other
 * digits; with no time of day it is noon, which stays on the right day.
 */
const DATE = /(?<!\d)((?:19|20)\d\d)([-_.]?)(\d\d)\2(\d\d)(?!\d)/g;
const TIME = /^(?:[-_. T]|\s+at\s+){1,3}(\d\d)[-_.: ]?(\d\d)[-_.: ]?(\d\d)(?:\d{1,3})?(?!\d)/;

export function wallClock(y: number, mo: number, d: number, h = 12, mi = 0, s = 0): number | undefined {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 60) return undefined;
  const t = new Date(y, mo - 1, d, h, mi, s);
  return t.getMonth() === mo - 1 && t.getDate() === d ? t.getTime() : undefined;
}

export function dateInName(name: string): number | undefined {
  for (const m of name.matchAll(DATE)) {
    const y = +m[1]!;
    if (y < 1990) continue;
    const c = TIME.exec(name.slice(m.index + m[0].length));
    const at = (c && wallClock(y, +m[3]!, +m[4]!, +c[1]!, +c[2]!, +c[3]!)) ?? wallClock(y, +m[3]!, +m[4]!);
    if (at !== undefined) return at;
  }
  return undefined;
}

/** "2026:11:14 09:30:12" as EXIF writes it, read as the clock on the wall where the photo was taken. */
export function exifDate(v: unknown): number | undefined {
  if (v instanceof Date) return Number.isNaN(+v) ? undefined : +v;
  const m = typeof v === "string" ? /^(\d{4})[:\-/](\d\d)[:\-/](\d\d)(?:[ T](\d\d):(\d\d)(?::(\d\d))?)?/.exec(v) : null;
  if (!m || +m[1]! < 1900) return undefined;
  return wallClock(+m[1]!, +m[2]!, +m[3]!, m[4] ? +m[4] : 12, m[5] ? +m[5] : 0, m[6] ? +m[6] : 0);
}

const lang = () => (typeof navigator === "undefined" ? "en-GB" : navigator.language || "en-GB");
const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(key: string, o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  let f = cache.get(key);
  if (!f) { f = new Intl.DateTimeFormat(lang(), o); cache.set(key, f); }
  return f;
}
export const monthYear = (t: number) => fmt("my", { month: "long", year: "numeric" }).format(t);
export const shortMonthYear = (t: number) => fmt("smy", { month: "short", year: "numeric" }).format(t);
export const shortMonth = (t: number) => fmt("sm", { month: "short" }).format(t);
export const fullDate = (t: number) => fmt("full", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(t);
export const clock = (t: number) => fmt("clock", { hour: "numeric", minute: "2-digit" }).format(t);
export function dayLabel(t: number, now = Date.now()): string {
  const thisYear = new Date(t).getFullYear() === new Date(now).getFullYear();
  const a = startOfDay(now), b = startOfDay(t);
  if (a === b) return "Today";
  if (startOfDay(a - 12 * 3600e3) === b) return "Yesterday";
  return thisYear ? fmt("d", { weekday: "short", day: "numeric", month: "short" }).format(t) : fmt("dy", { day: "numeric", month: "short", year: "numeric" }).format(t);
}
export function startOfDay(t: number): number { const d = new Date(t); d.setHours(0, 0, 0, 0); return +d; }
export function monthKey(t: number): number { const d = new Date(t); return d.getFullYear() * 12 + d.getMonth(); }
