// Two machines, one cable, and the ring the reader has routed so far. Each hop
// that crosses takes its share of the cable's width.

import { DEALT, GPUS, GROUPED, SIZES, isRing, machine, ring, sharing, slowHops, timeText, total } from "../model.ts";

const W = 360;
const H = 214;
const TOP = 24;
const R = 17;
/** Inner edges of the two machines: the cable runs between them. */
const EDGE = [136, 224];
const X = [40, 98, 262, 320];
const Y = [70, 164];
const at = (g: number): [number, number] => [X[machine(g) * 2 + (g % 2)], Y[Math.floor((g % 4) / 2)]];
/** The cable's two lanes: from A to B, and back. */
const LANE = 26;
const laneTop = [88, 120];

const f = (v: number): string => v.toFixed(1).replace(/\.0$/, "");

/** Pairs [from, to] of the hops placed so far; the closing one only when the ring is whole. */
function hopsOf(order: number[]): [number, number][] {
  const out = order.slice(1).map((g, i): [number, number] => [order[i], g]);
  if (isRing(order)) out.push([order[GPUS - 1], order[0]]);
  return out;
}

const head = (x: number, y: number, dx: number, dy: number): string => {
  const l = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / l, dy / l];
  const p = (a: number, b: number) => `${f(x - ux * a - uy * b)} ${f(y - uy * a + ux * b)}`;
  return `<path class="rr-head" d="M${f(x)} ${f(y)}L${p(9, 4.5)}L${p(9, -4.5)}Z"/>`;
};

export function drawing(order: number[]): string {
  const hops = hopsOf(order);
  const crossing = [0, 1].map((m) => hops.filter(([a, b]) => machine(a) === m && machine(b) !== m).length);
  // Lanes from top to bottom in the order of the GPUs they join, which leaves the fewest lines crossing.
  const height = ([a, b]: [number, number]) => at(a)[1] + at(b)[1] + (at(a)[1] - at(b)[1]) / 8;
  const lane = new Map([0, 1].flatMap((m) => hops.filter(([a, b]) => machine(a) === m && machine(b) !== m).sort((p, q) => height(p) - height(q)).map(([a], i) => [a, i] as const)));
  const lines: string[] = [];
  const bands: string[] = [];
  for (const [a, b] of hops) {
    const [ax, ay] = at(a);
    const [bx, by] = at(b);
    const m = machine(a);
    if (m === machine(b)) {
      // Bowed to one side, so that a hop and its return don't cover each other.
      const l = Math.hypot(bx - ax, by - ay);
      const [ux, uy] = [(bx - ax) / l, (by - ay) / l];
      const [cx, cy] = [(ax + bx) / 2 + uy * 12, (ay + by) / 2 - ux * 12];
      const edge = (x: number, y: number, r: number): [number, number] => {
        const d = Math.hypot(cx - x, cy - y);
        return [x + ((cx - x) / d) * r, y + ((cy - y) / d) * r];
      };
      const [sx, sy] = edge(ax, ay, R);
      const [ex, ey] = edge(bx, by, R + 2);
      lines.push(`<path class="rr-hop" d="M${f(sx)} ${f(sy)}Q${f(cx)} ${f(cy)} ${f(ex)} ${f(ey)}"/>${head(ex, ey, ex - cx, ey - cy)}`);
    } else {
      const share = LANE / crossing[m];
      const y = laneTop[m] + share * (lane.get(a)! + 0.5);
      const dir = m === 0 ? 1 : -1;
      const sx = ax + dir * R * 0.7;
      const sy = ay + Math.sign(y - ay) * R * 0.7;
      const ex = bx - dir * (R + 2) * 0.7;
      const ey = by + Math.sign(y - by) * (R + 2) * 0.7;
      const [x0, x1] = [EDGE[m], EDGE[1 - m]];
      lines.push(`<path class="rr-hop" d="M${f(sx)} ${f(sy)}Q${f(x0 - dir * 18)} ${f(y)} ${x0} ${f(y)}M${x1} ${f(y)}Q${f(x1 + dir * 18)} ${f(y)} ${f(ex)} ${f(ey)}"/>${head(ex, ey, ex - (x1 + dir * 18), ey - y)}`);
      bands.push(`<rect class="rr-band" x="${EDGE[0]}" y="${f(y - share / 2 + 0.75)}" width="${EDGE[1] - EDGE[0]}" height="${f(share - 1.5)}"/>`);
    }
  }
  const lanes = [0, 1].map((m) => `<rect class="rr-lane" x="${EDGE[0]}" y="${laneTop[m]}" width="${EDGE[1] - EDGE[0]}" height="${LANE}"/>`).join("");
  const arrows = [0, 1]
    .map((m) => {
      const y = m === 0 ? laneTop[0] - 7 : laneTop[1] + LANE + 16;
      const n = crossing[m];
      return `<text class="rr-share" x="180" y="${y}" text-anchor="middle">${m === 0 ? "" : "← "}${n === 0 ? "free" : n === 1 ? "whole" : `1/${n} each`}${m === 0 ? " →" : ""}</text>`;
    })
    .join("");
  const boxes = [0, 1]
    .map((m) => {
      const x = m === 0 ? 1 : EDGE[1];
      return `<rect class="rr-machine" x="${x}" y="${TOP}" width="135" height="${H - TOP - 1}" rx="6"/><text class="rr-name" x="${x + 67.5}" y="15" text-anchor="middle">machine ${"AB"[m]}</text>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${boxes}${lanes}${bands.join("")}${lines.join("")}<text class="rr-name" x="180" y="${H - 6}" text-anchor="middle">cable</text>${arrows}</svg>`;
}

/** One button a GPU, laid over the drawing. It shows the GPU's place in the ring. */
export function gpus(order: number[], live: boolean): string {
  return Array.from({ length: GPUS }, (_, g) => {
    const [x, y] = at(g);
    const place = order.indexOf(g);
    return `<button type="button" class="rr-gpu${place < 0 ? " rr-open" : ""}" data-gpu="${g}" style="left:${f((x / W) * 100)}%;top:${f((y / H) * 100)}%" aria-label="${gpuLabel(order, g)}"${live ? "" : " disabled"}>${place < 0 ? "" : place + 1}</button>`;
  }).join("");
}

export function gpuLabel(order: number[], g: number): string {
  const place = order.indexOf(g);
  return `Machine ${"AB"[machine(g)]}, GPU ${(g % 4) + 1}: ${place < 0 ? "not in the ring yet" : `number ${place + 1} in the ring`}`;
}

/** The slowest ring sets the bar's length, one scale for each size. */
const longest = SIZES.map((s) => total(ring(DEALT, s.bytes)));
const fastest = SIZES.map((s) => total(ring(GROUPED, s.bytes)));

export function result(order: number[], which: number): string {
  if (!isRing(order)) {
    const left = GPUS - order.length;
    return `<p class="rr-time rr-wait">…</p><div class="rr-bar"></div><p class="rr-say">${order.length ? `${left} more to connect. The last returns to number 1.` : "Select the first GPU."}</p>`;
  }
  const t = ring(order, SIZES[which].bytes);
  const pct = (v: number) => ((v / longest[which]) * 100).toFixed(1);
  const n = sharing(order);
  const slow = slowHops(order);
  const best = total(t) <= fastest[which] * 1.0001;
  const say = which === 0 ? (n === 1 ? "Each hop has the whole cable." : `At every step ${n} hops share the cable in each direction.`) : `Of ${2 * (GPUS - 1)} successive hops, ${slow} cross the cable.`;
  return `<p class="rr-time">${timeText(total(t))}</p><div class="rr-bar" role="img" aria-label="${timeText(t.steps)} of delays, ${timeText(t.bytes)} moving bytes"><i class="gi-steps" style="width:${pct(t.steps)}%"></i><i class="gi-bytes" style="width:${pct(t.bytes)}%"></i></div><p class="rr-say">${say}${best ? " <b>No ring is faster.</b>" : ""}</p>`;
}

export function render(): string {
  const sizes = SIZES.map((s, i) => `<label><input type="radio" name="rr-size" value="${i}"${i === 0 ? " checked" : ""} disabled> ${s.label}</label>`).join("");
  return `<div class="rr-board"><div data-part="drawing">${drawing(DEALT)}</div><div data-part="gpus">${gpus(DEALT, false)}</div></div>
<div class="rr-side"><fieldset class="rr-sizes"><legend>Every GPU holds</legend>${sizes}</fieldset>
<div data-part="result" aria-live="polite">${result(DEALT, 0)}</div>
<p class="rr-how">Click the GPUs in order to set another ring. Clicking the latest one removes it.</p></div>`;
}
