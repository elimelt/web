// The recorded run as a drawing: a line per process, an arrow per transfer,
// and a cut through all three. Places run from 0 to 23, one per event, so the
// spacing shows order and not time. Everything takes fractional places, which
// is how the cut is pulled straight in small steps.

import { EVENTS, MESSAGES, NAMES, inside, type Cut, type State } from "./run.ts";

export interface Size { name: "wide" | "slim"; w: number; left: number; right: number; row: number; top: number; h: number }
export const SIZES: Size[] = [
  { name: "wide", w: 656, left: 38, right: 14, row: 84, top: 32, h: 232 },
  { name: "slim", w: 352, left: 27, right: 9, row: 88, top: 30, h: 236 },
];
export const LAST = 23;
export const X = (z: Size, place: number): number => z.left + ((place + 1) / (LAST + 2)) * (z.w - z.left - z.right);
export const Y = (z: Size, p: number): number => z.top + p * z.row;
const n1 = (v: number): string => v.toFixed(1);

function arrow(x1: number, y1: number, x2: number, y2: number, cls: string, stop = 5): string {
  const d = Math.hypot(x2 - x1, y2 - y1);
  const [ux, uy] = [(x2 - x1) / d, (y2 - y1) / d];
  const [x, y] = [x2 - ux * stop, y2 - uy * stop];
  const side = (s: number) => `${n1(x - ux * 7 - s * uy * 3.4)} ${n1(y - uy * 7 + s * ux * 3.4)}`;
  return `<path class="${cls}" d="M${n1(x1 + ux * 4)} ${n1(y1 + uy * 4)}L${n1(x - ux * 6)} ${n1(y - uy * 6)}"/><path class="${cls} cg-head" d="M${n1(x)} ${n1(y)}L${side(1)}L${side(-1)}Z"/>`;
}

/** A number on an arrow, over a patch of paper so that lines don't cross it. */
function tag([x, y]: number[], text: string, cls: string): string {
  const w = text.length * 7 + 4;
  return `<rect class="cg-patch" x="${n1(x - w / 2)}" y="${n1(y - 8)}" width="${w}" height="15" rx="3"/><text class="${cls}" x="${n1(x)}" y="${n1(y + 4)}">${text}</text>`;
}

/** first: this marker made its receiver write down its balance. */
export interface MarkerLine { from: number; to: number; x1: number; x2: number; first: boolean }
export interface View {
  cut: Cut;
  state: State;
  /** The place of each event. */
  at: number[][];
  /** The place where the cut crosses each process. */
  line: number[];
  markers?: MarkerLine[];
}

export function drawing(z: Size, v: View): string {
  const out: string[] = [];
  const xs = v.line.map((p) => X(z, p));
  const [top, bottom] = [Y(z, 0) - 20, Y(z, 2) + 20];
  const edge = [[xs[0], top], ...xs.map((x, p) => [x, Y(z, p)]), [xs[2], bottom]].map(([x, y]) => `${n1(x)},${n1(y)}`);
  out.push(`<polygon class="cg-past" points="${z.left - 6},${top} ${edge.join(" ")} ${z.left - 6},${bottom}"/>`);
  for (const p of [0, 1, 2]) {
    out.push(`<path class="cg-life" d="M${z.left - 6} ${Y(z, p)}H${z.w - z.right}"/><text class="cg-name" x="0" y="${Y(z, p) + 4}">${NAMES[p]}</text>`);
  }
  const tags: { id: number; cls: string; ends: number[] }[] = [];
  const flight = new Set(v.state.flight);
  const orphan = new Set(v.state.orphans);
  // Marked transfers last, so that they lie on top.
  const ids = MESSAGES.map((_, i) => i).sort((a, b) => Number(flight.has(a)) - Number(flight.has(b)) || Number(orphan.has(a)) - Number(orphan.has(b)));
  for (const i of ids) {
    const m = MESSAGES[i];
    const [x1, y1] = [m.from ? X(z, v.at[m.from[0]][m.from[1] - 1]) : z.left - 6, m.from ? Y(z, m.src) : Y(z, m.src) + (Y(z, m.dst) - Y(z, m.src)) * 0.55];
    const [x2, y2] = [X(z, v.at[m.to[0]][m.to[1] - 1]), Y(z, m.dst)];
    const cls = orphan.has(i) ? "cg-orphan" : flight.has(i) ? "cg-flight" : "cg-sent";
    out.push(arrow(x1, y1, x2, y2, cls));
    if (cls === "cg-sent" && z.name === "slim") continue;
    tags.push({ id: i, cls, ends: [x1, y1, x2, y2] });
  }
  out.push(`<polyline class="cg-cut${orphan.size ? " cg-bad" : ""}" points="${edge.join(" ")}"/>`);
  for (const k of v.markers ?? []) out.push(arrow(X(z, k.x1), Y(z, k.from), X(z, k.x2), Y(z, k.to), k.first ? "cg-marker cg-first" : "cg-marker", 1));
  // Where each receiver wrote its balance down; the process that began has the handle.
  for (const k of (v.markers ?? []).filter((m) => m.first)) out.push(`<path class="cg-bar" d="M${n1(X(z, v.line[k.to]))} ${Y(z, k.to) - 8}v16"/>`);
  // The numbers that matter choose their spots first; the rest avoid them, or stay away.
  const taken: number[][] = [];
  const texts = tags.reverse().map(({ id, cls, ends: [x1, y1, x2, y2] }) => {
    // An arrow that passes a middle process keeps its number clear of that line.
    const spots = (Math.abs(MESSAGES[id].src - MESSAGES[id].dst) === 2 ? [0.27, 0.2, 0.34, 0.7, 0.78] : [0.42, 0.54, 0.32, 0.64, 0.25]).map((f) => [x1 + (x2 - x1) * f, y1 + (y2 - y1) * f]);
    const free = spots.find(([x, y]) => taken.every(([a, b]) => Math.abs(a - x) > 19 || Math.abs(b - y) > 15));
    if (!free && cls === "cg-sent") return "";
    taken.push(free ?? spots[0]);
    return tag(free ?? spots[0], `${MESSAGES[id].amount}`, `${cls} cg-tag`);
  });
  out.push(...texts.reverse());
  EVENTS.forEach((es, p) => es.forEach((e, i) => out.push(`<circle class="cg-event${inside([p, e.k], v.cut) ? " cg-in" : ""}" cx="${n1(X(z, v.at[p][i]))}" cy="${Y(z, p)}" r="${z.name === "slim" ? 3 : 3.6}"/>`)));
  return out.join("");
}

export const money = (n: number): string => n.toLocaleString("en-US");

/** The cut across process p after every event placed left of x. */
export const cutAt = (at: number[][], line: number[]): Cut => line.map((x, p) => at[p].filter((a) => a < x).length);

/** The place of the pointer on the drawing under it. */
export function pointAt(svg: SVGSVGElement, z: Size, event: PointerEvent): { p: number; slot: number } {
  const r = svg.getBoundingClientRect();
  const scale = z.w / (r.width || z.w);
  const [x, y] = [(event.clientX - r.left) * scale, (event.clientY - r.top) * scale];
  const place = ((x - z.left) / (z.w - z.left - z.right)) * (LAST + 2) - 1;
  return { p: Math.max(0, Math.min(2, Math.round((y - z.top) / z.row))), slot: Math.max(-0.5, Math.min(LAST + 0.5, Math.round(place - 0.5) + 0.5)) };
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const mixAll = (a: number[], b: number[], t: number): number[] => a.map((v, i) => mix(v, b[i], t));

/** Runs step(0..1) over half a second, or at once for those who ask for less motion. */
export function glide(step: (t: number) => void): () => void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    step(1);
    return () => {};
  }
  let frame = 0;
  let start = 0;
  const tick = (now: number) => {
    start ||= now;
    const t = Math.min(1, (now - start) / 600);
    step(t * t * (3 - 2 * t));
    if (t < 1) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

/** What the reader takes hold of, on a rim of paper; slimmer where the events stand closer. */
export function knob(z: Size): string {
  const w = z.name === "slim" ? 4 : 7;
  return `<rect class="cg-area" x="-20" y="-22" width="40" height="44"/><rect class="cg-rim" x="${-w / 2 - 1}" y="-15" width="${w + 2}" height="30" rx="3"/><rect class="cg-knob" x="${-w / 2}" y="-14" width="${w}" height="28" rx="2"/>`;
}
