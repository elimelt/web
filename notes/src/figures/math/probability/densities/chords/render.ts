// A still: three ways to draw a random chord. Sixty chords each, with the random
// number that decides the length spaced evenly, so the shares come out exactly.

import { uniform } from "../uniform.ts";

export const CHORDS = 60;
export interface Way {
  name: string;
  /** Distance of the chord's midpoint from the center, from a number between 0 and 1. */
  distance: (u: number) => number;
  /** Density of that distance. */
  density: (d: number) => number;
  chance: string;
}
export const WAYS: Way[] = [
  { name: "Join two random points of the circle", distance: (u) => Math.abs(Math.cos(Math.PI * u)), density: (d) => 2 / (Math.PI * Math.sqrt(1 - d * d)), chance: "1/3" },
  { name: "Midpoint at a random distance", distance: (u) => u, density: () => 1, chance: "1/2" },
  { name: "Midpoint anywhere in the disc", distance: (u) => Math.sqrt(u), density: (d) => 2 * d, chance: "1/4" },
];
/** The side of the triangle is half a radius from the center. */
export const isLong = (d: number): boolean => d < 0.5;

export const chords = (way: Way, seed: number): { d: number; angle: number }[] => {
  const next = uniform(seed);
  return Array.from({ length: CHORDS }, (_, i) => ({ d: way.distance((i + 0.5) / CHORDS), angle: 2 * Math.PI * next() }));
};

const n = (v: number): string => v.toFixed(1);
const TOP = 2.4;
const px = (d: number): string => n(200 * d);
const py = (f: number): string => n(60 * (1 - Math.min(f, TOP) / TOP));

function panel(way: Way, index: number): string {
  const lines = { long: "", short: "" };
  let mids = "";
  for (const { d, angle } of chords(way, 7 + index)) {
    const half = 100 * Math.sqrt(1 - d * d);
    const [c, s, r] = [Math.cos(angle), Math.sin(angle), 100 * d];
    lines[isLong(d) ? "long" : "short"] += `M${n(r * c - half * s)} ${n(r * s + half * c)}L${n(r * c + half * s)} ${n(r * s - half * c)}`;
    mids += `M${n(r * c)} ${n(r * s)}h0`;
  }
  const curve = (from: number, to: number) => Array.from({ length: 41 }, (_, i) => from + ((to - from) * i) / 40).map((d) => `L${px(d)} ${py(way.density(Math.min(d, 0.9999)))}`).join("");
  return `<div><svg viewBox="-103 -103 206 206" aria-hidden="true"><circle r="100"/><path class="ch-short" d="${lines.short}"/><path class="ch-long" d="${lines.long}"/><path class="ch-mid" d="${mids}"/></svg>
<p class="ch-name">${way.name}</p><p class="ch-chance"><b>${way.chance}</b> are long</p>
<svg class="ch-plot" viewBox="0 0 200 61" aria-hidden="true"><path class="ch-far" d="M100 60${curve(0.5, 1)}V60Z"/><path class="ch-near" d="M0 60${curve(0, 0.5)}V60Z"/><path class="ch-base" d="M0 60H200"/></svg></div>`;
}

export function render(): string {
  return `<div class="ch-row" role="img" aria-label="Three circles with 60 random chords each. Joining two random points makes a third of them long, a random distance for the midpoint makes half long, and a midpoint anywhere in the disc makes a quarter long.">${WAYS.map(panel).join("")}</div>
<p class="ch-note">Dots are midpoints. Below each: density of the midpoint’s distance from the center, from 0 to 1. <span>Blue</span> marks midpoints nearer than one half, whose chords are long.</p>`;
}
