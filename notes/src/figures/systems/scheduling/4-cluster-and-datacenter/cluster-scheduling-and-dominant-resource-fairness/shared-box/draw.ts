// The square both figures draw: width is all CPUs, height is all memory. Builds fill it
// from the lower left and search from the upper right, so neither may pass the other.

import type { Rule, Vec } from "./model.ts";

export const SIZE = 300;
export const LEFT = 38;
export const TOP = 8;
export const WIDTH = 344;
export const HEIGHT = 352;
export const TEAMS = ["builds", "search"] as const;

const n = (x: number): string => String(Math.round(x * 10) / 10);
export const pct = (x: number): string => `${Math.round(x * 100)}%`;

/** Where a holding of team u ends, in drawing units. */
export const point = (u: number, [c, m]: Vec): Vec => (u ? [LEFT + SIZE - c * SIZE, TOP + m * SIZE] : [LEFT + c * SIZE, TOP + SIZE - m * SIZE]);

const corner = (u: number): Vec => point(u, [0, 0]);

export function rect(u: number, held: Vec, cls: string): string {
  const [x, y] = point(u, held);
  const [x0, y0] = corner(u);
  return `<rect class="${cls} dq-t${u}" x="${n(Math.min(x, x0))}" y="${n(Math.min(y, y0))}" width="${n(Math.abs(x - x0))}" height="${n(Math.abs(y - y0))}"/>`;
}

/** From the team's corner along its demand: to the edge of the square, or a little past what it holds. */
export function ray(u: number, d: Vec, cls: string, held?: Vec): string {
  const most = Math.max(d[0], d[1]);
  const k = Math.min(1, held ? Math.max(...held) + 0.12 : 1) / most;
  const [x, y] = point(u, [d[0] * k, d[1] * k]);
  const [x0, y0] = corner(u);
  return `<line class="${cls} dq-t${u}" x1="${n(x0)}" y1="${n(y0)}" x2="${n(x)}" y2="${n(y)}"/>`;
}

/** All holdings the rule counts as equal to this one. */
export function levelLine(u: number, rule: Rule, held: Vec): string {
  if (rule === "market") return "";
  const s = rule === "cpu" ? held[0] : rule === "sum" ? held[0] + held[1] : Math.max(...held);
  const path: Vec[] =
    rule === "cpu" ? [[s, 0], [s, 1]]
    : rule === "largest" ? [[s, 0], [s, s], [0, s]]
    : s <= 1 ? [[s, 0], [0, s]] : [[1, s - 1], [s - 1, 1]];
  return `<polyline class="dq-level dq-t${u}" points="${path.map((p) => point(u, p).map(n).join(",")).join(" ")}"/>`;
}

/** Two bars, one under the square and one beside it: who holds how much of each resource. */
export function bars(held: [Vec, Vec]): string {
  const [a, b] = held;
  const y = TOP + SIZE + 7;
  const x = LEFT - 17;
  const w = (v: number) => n(v * SIZE);
  return `<g class="dq-bars"><rect class="dq-free" x="${LEFT}" y="${y}" width="${SIZE}" height="10"/><rect class="dq-solid dq-t0" x="${LEFT}" y="${y}" width="${w(a[0])}" height="10"/><rect class="dq-solid dq-t1" x="${n(LEFT + SIZE - b[0] * SIZE)}" y="${y}" width="${w(b[0])}" height="10"/>
<rect class="dq-free" x="${x}" y="${TOP}" width="10" height="${SIZE}"/><rect class="dq-solid dq-t0" x="${x}" y="${n(TOP + SIZE - a[1] * SIZE)}" width="10" height="${w(a[1])}"/><rect class="dq-solid dq-t1" x="${x}" y="${TOP}" width="10" height="${w(b[1])}"/></g>
<text x="${LEFT}" y="${y + 27}">${pct(a[0])}</text><text class="dq-axis" x="${LEFT + SIZE / 2}" y="${y + 27}" text-anchor="middle">CPUs</text><text x="${LEFT + SIZE}" y="${y + 27}" text-anchor="end">${pct(b[0])}</text>
<text transform="translate(${x - 6} ${TOP + SIZE}) rotate(-90)">${pct(a[1])}</text><text class="dq-axis" transform="translate(${x - 6} ${TOP + SIZE / 2}) rotate(-90)" text-anchor="middle">memory</text><text transform="translate(${x - 6} ${TOP}) rotate(-90)" text-anchor="end">${pct(b[1])}</text>`;
}

export const frame = `<rect class="dq-frame" x="${LEFT}" y="${TOP}" width="${SIZE}" height="${SIZE}"/>`;

export const names = `<text class="dq-name dq-t0" x="${LEFT + 7}" y="${TOP + SIZE - 8}">builds</text><text class="dq-name dq-t1" x="${LEFT + SIZE - 7}" y="${TOP + 18}" text-anchor="end">search</text>`;

/** A round handle that keeps its element while the drawing changes, so focus and drags survive. */
export function handle(u: number, held: Vec, label: string, degrees: number, part: string): string {
  const [x, y] = point(u, held);
  return `<g class="dq-handle dq-t${u}" data-part="${part}" transform="translate(${n(x)} ${n(y)})" role="slider" tabindex="0" aria-label="${label}" aria-valuemin="4" aria-valuemax="86" aria-valuenow="${Math.round(degrees)}" aria-valuetext="${ratio(degrees)}"><circle class="dq-hit" r="22"/><circle class="dq-knob" r="8"/></g>`;
}

/** A demand in words, one resource set to 1. */
export function ratio(degrees: number): string {
  const t = Math.tan((degrees * Math.PI) / 180);
  const f = (x: number) => (Math.round(x * 10) / 10).toString();
  return t >= 1 ? `1% of the CPUs with every ${f(t)}% of the memory` : `${f(1 / t)}% of the CPUs with every 1% of the memory`;
}

export const move = (g: Element, u: number, held: Vec, degrees: number): void => {
  g.setAttribute("transform", `translate(${point(u, held).map(n).join(" ")})`);
  g.setAttribute("aria-valuenow", String(Math.round(degrees)));
  g.setAttribute("aria-valuetext", ratio(degrees));
};
