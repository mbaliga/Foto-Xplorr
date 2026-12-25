export function bytes(n: number): string {
  if (n < 1000) return `${n} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let v = n / 1000, i = 0;
  while (v >= 999.5 && i < u.length - 1) { v /= 1000; i++; }
  return `${v < 10 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v)} ${u[i]}`;
}
export function length(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}` : `${m}`) + ":" + String(s % 60).padStart(2, "0");
}
export function count(n: number, one: string, many = one + "s"): string { return `${n.toLocaleString()} ${n === 1 ? one : many}`; }
export function shutter(s: number): string { return s >= 0.3 ? `${+s.toFixed(1)} s` : `1/${Math.round(1 / s)} s`; }
export function coords([lat, lon]: [number, number], places = 5): string {
  return `${Math.abs(lat).toFixed(places)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(places)}° ${lon < 0 ? "W" : "E"}`;
}
