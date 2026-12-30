// Point clouds as one path of zero-length strokes each: far smaller than a circle per point.
import type { Points } from "./model.ts";

export const SIZE = 100;
/** Points outside the plane are left out; count them with outside(). */
export function cloud(xy: Points, cls: string, lim: number): string {
  const at = (v: number) => (((v + lim) / (2 * lim)) * SIZE).toFixed(1);
  let d = "";
  for (let i = 0; i < xy.length; i += 2) if (inside(xy[i], xy[i + 1], lim)) d += `M${at(xy[i])} ${at(-xy[i + 1])}h0`;
  return `<path class="${cls}" d="${d}"/>`;
}
const inside = (x: number, y: number, lim: number) => Math.abs(x) <= lim && Math.abs(y) <= lim;
export function outside(xy: Points, lim: number): number {
  let n = 0;
  for (let i = 0; i < xy.length; i += 2) n += Number(!inside(xy[i], xy[i + 1], lim));
  return n;
}
export const plane = (inner: string, label: string, view = `0 0 ${SIZE} ${SIZE}`): string => `<svg viewBox="${view}" role="img" aria-label="${label}">${inner}</svg>`;
