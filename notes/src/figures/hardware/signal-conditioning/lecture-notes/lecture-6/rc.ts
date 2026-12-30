// The course's loop, 2.2 kΩ and 100 nF on a source that swings to 1 V, solved
// from the drawn circuit. All three figures of this note take their numbers here.

import { cx, degrees, size, solveAc, text, type Complex, type Part, type Point, type TextOptions } from "#lib/schematic.ts";

export const R = 2200;
export const C = 100e-9;
export const CUTOFF = 1 / (2 * Math.PI * R * C);

const LOOP: readonly Part[] = [
  { id: "source", kind: "V", a: "in", b: "0", value: 1 },
  { id: "r", kind: "R", a: "in", b: "out", value: R },
  { id: "c", kind: "C", a: "out", b: "0", value: C },
];

export type Name = "source" | "r" | "c";
/** Each voltage as an arrow: its length is the peak, its angle the head start on the source. */
export function arrows(hertz: number): Record<Name, Complex> {
  const s = solveAc(LOOP, 2 * Math.PI * hertz);
  return { source: cx(1), r: s.across("r"), c: s.across("c") };
}
export const peak = size;
export const lead = degrees;
/** The voltage itself at one moment, `turn` degrees after the source's peak. */
export const moment = (z: Complex, turn: number): number => size(z) * Math.cos(((lead(z) + turn) * Math.PI) / 180);

/** What a colour means in this note. */
export const INK: Record<Name, string> = { source: "var(--ink)", r: "var(--c-green)", c: "var(--c-purple)" };
export const tint = (name: Name, svg: string): string => `<g style="color:${INK[name]}">${svg.replaceAll("fill:var(--ink)", `fill:${INK[name]}`)}</g>`;
export const word = (name: Name, at: Point, s: string, o: TextOptions = {}): string => tint(name, text(at, s, o));
/** An arrow from a to b, its head in the colour of its shaft. */
export function arrow(a: Point, b: Point, width = 2.4): string {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const n = Math.hypot(dx, dy) || 1;
  const h = Math.min(10, n * 0.6);
  const [ux, uy] = [dx / n, dy / n];
  const at = (back: number, side: number): string => `${(b[0] - ux * back - uy * side).toFixed(1)} ${(b[1] - uy * back + ux * side).toFixed(1)}`;
  return `<path d="M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${at(h * 0.8, 0)}" stroke-width="${width}" stroke-linecap="butt"/><path d="M${at(0, 0)}L${at(h, h * 0.45)}L${at(h, -h * 0.45)}Z" fill="currentColor" stroke="none"/>`;
}
export const signed = (v: number): string => (Math.abs(v) < 0.005 ? "0.00" : `${v < 0 ? "−" : ""}${Math.abs(v).toFixed(2)}`);
