// The network as pipes as wide as they can carry, the wall as the border of
// the ground it takes in, and one scale that holds both numbers.

import { DOTS, NET, narrowest, next, pushAll, reached, tip, value, visited, wall, type Step } from "./model.ts";

export interface View {
  flow: number[];
  path: Step[];
  /** Dots behind the wall; null while a search from s still reaches t. */
  inside: string[] | null;
  /** Whether arrows may be walked backwards, with the search drawing the wall. */
  back: boolean;
  note: string;
}

type P = [number, number];
const W = 560;
const H = 320;
const AT: Record<string, P> = { s: [46, 160], a: [200, 60], b: [200, 260], c: [372, 60], d: [372, 260], t: [514, 160] };
const R = 19;
const WIDE = 2.3;
/** The end of the scale: the widest wall there is lets 28 through. */
const TOP = 28;

// The ground is cut into one piece per dot. No four pieces share a corner, so
// a wall round b does not touch the arrow from a to d.
const J: P = [118, 160];
const K: P = [446, 160];
const L: P = [267, 176];
const M: P = [305, 144];
const LAND: Record<string, P[]> = {
  s: [[0, 0], [118, 0], J, [118, H], [0, H]],
  a: [[118, 0], [300, 0], M, L, J],
  b: [J, L, [272, H], [118, H]],
  c: [[300, 0], [446, 0], K, M],
  d: [L, M, K, [446, H], [272, H]],
  t: [[446, 0], [W, 0], [W, H], [446, H], K],
};
const BORDERS: [string, string, P, P][] = [
  ["s", "a", [118, 0], J],
  ["s", "b", J, [118, H]],
  ["a", "b", J, L],
  ["a", "d", L, M],
  ["b", "d", L, [272, H]],
  ["a", "c", M, [300, 0]],
  ["c", "d", M, K],
  ["c", "t", [446, 0], K],
  ["d", "t", K, [446, H]],
];
/** Where each number stands, off its pipe. */
const LABEL: Record<string, P> = { sa: [92, 98], sb: [92, 236], ab: [232, 142], ac: [252, 38], ad: [342, 178], bd: [318, 290], ct: [462, 92], dt: [462, 240] };

const n = (x: number) => Number(x.toFixed(1));
const pts = (ps: P[]) => ps.map((p) => p.map(n).join(",")).join(" ");
const sum = (xs: number[]) => (xs.length > 1 ? `${xs.join(" + ")} = ${xs.reduce((a, b) => a + b, 0)}` : `${xs[0] ?? 0}`);
const names = (xs: string[]) => xs.map((x) => `<i>${x}</i>`).join(" ");

function line(i: number): { a: P; b: P; along: P; side: P } {
  const [p, q] = [AT[NET[i].from], AT[NET[i].to]];
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const along: P = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
  return { a: [p[0] + along[0] * R, p[1] + along[1] * R], b: [q[0] - along[0] * (R + 3), q[1] - along[1] * (R + 3)], along, side: [-along[1], along[0]] };
}

function head(at: P, along: P, side: P, half: number, size: number): string {
  const base: P = [at[0] - along[0] * size, at[1] - along[1] * size];
  return pts([at, [base[0] + side[0] * half, base[1] + side[1] * half], [base[0] - side[0] * half, base[1] - side[1] * half]]);
}

export function sceneSvg(v: View, live: boolean): string {
  const open = next(v.flow, v.path, v.back);
  const on = (i: number) => v.path.some((s) => s.i === i);
  const inside = v.inside ?? [];
  const land = inside.map((d) => `<polygon class="sq-land" points="${pts(LAND[d])}"/>`).join("");
  const border = BORDERS.filter(([x, y]) => inside.includes(x) !== inside.includes(y)).map(([, , p, q]) => `<path d="M${p}L${q}"/>`).join("");

  const pipes = NET.map((arrow, i) => {
    const { a, b, along, side } = line(i);
    const half = (arrow.cap * WIDE) / 2;
    const f = v.flow[i];
    const stop: P = [b[0] - along[0] * 11, b[1] - along[1] * 11];
    const fits = open.some((s) => s.i === i);
    const crosses = v.inside && inside.includes(arrow.from) && !inside.includes(arrow.to);
    const d = `M${a.map(n)}L${stop.map(n)}`;
    const tail: P = [a[0] + along[0] * 2, a[1] + along[1] * 2];
    // Flow can be taken back: a second, hollow head at the arrow's start.
    const reverse = v.back && f > 0 ? `<polygon class="sq-back" points="${head(tail, [-along[0], -along[1]], side, half + 5.5, 18)}"/>` : "";
    const [x, y] = LABEL[arrow.from + arrow.to];
    const label = `${arrow.from} to ${arrow.to}, carries ${f} of ${arrow.cap}`;
    return `<g class="sq-arrow${fits ? " sq-fits" : ""}${on(i) ? " sq-on" : ""}${crosses ? " sq-out" : ""}" data-arrow="${i}"${live ? ` tabindex="0" role="button" aria-label="Edge ${label}"` : ""}>
<path class="sq-hit" d="M${a.map(n)}L${b.map(n)}"/><path class="sq-sel" d="${d}" stroke-width="${n(half * 2 + 7)}"/>
<path class="sq-pipe" d="${d}" stroke-width="${n(half * 2)}"/>${f ? `<path class="sq-flow" d="${d}" stroke-width="${n(f * WIDE)}"/>` : ""}
<polygon class="sq-head" points="${head(b, along, side, half + 4, 13)}"/>${reverse}
<text class="sq-num" x="${x}" y="${y}">${f ? `${f}/` : ""}${arrow.cap}</text></g>`;
  }).join("");

  const seen = visited(v.path);
  const dots = DOTS.map((d) => {
    const [x, y] = AT[d];
    const isIn = inside.includes(d);
    const free = live && !v.back && d !== "s" && d !== "t";
    return `<g class="sq-dot${isIn ? " sq-in" : ""}${v.path.length && seen.includes(d) ? " sq-seen" : ""}${free ? " sq-free" : ""}"${free ? ` data-dot="${d}" tabindex="0" role="button" aria-pressed="${isIn}" aria-label="${d}, on the ${isIn ? "source" : "sink"} side of the cut"` : ""}><circle cx="${x}" cy="${y}" r="${R}"/><text x="${x}" y="${y + 6}">${d}</text></g>`;
  }).join("");

  const w = v.inside && wall(v.flow, inside);
  const label = `Flow network. Flow ${value(v.flow)}.${w ? ` Cut around ${inside.join(", ")} with capacity ${w.limit}.` : ""}`;
  return `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="${label}">${land}${pipes}<g class="sq-wall">${border}</g>${dots}</svg>`;
}

const at = (x: number) => `${n((x / TOP) * 100)}%`;

export function scaleHtml(v: View): string {
  const f = value(v.flow);
  const limit = v.inside && wall(v.flow, v.inside).limit;
  return `<div class="sq-track"><i class="sq-fill" style="width:${at(f)}"></i>${limit !== null ? `<i class="sq-gap" style="left:${at(f)};width:${at(limit - f)}"></i>` : ""}${limit !== null ? `<i class="sq-post" style="left:${at(limit)}"></i>` : ""}</div>
<span class="sq-below${f ? "" : " sq-zero"}" style="left:${at(f)}"><b>${f}</b> sent</span>${limit !== null ? `<span class="sq-above" style="left:${at(limit)}"><b>${limit}</b> at most</span>` : ""}`;
}

export function pathNote(v: View): string {
  if (!v.path.length) return v.note;
  const room = narrowest(v.flow, v.path);
  const dead = tip(v.path) !== "t" && !next(v.flow, v.path, v.back).length;
  return `${names(visited(v.path))} can carry ${room}.${dead ? " No edge leads on." : ""}`;
}

export function wallNote(v: View): string {
  if (!v.inside) return "A search from <i>s</i> still reaches <i>t</i>.";
  const w = wall(v.flow, v.inside);
  return `Cut around ${names(v.inside)}: ${sum(w.caps)} at most. Now ${w.out} out${w.back ? `, ${w.back} back in` : ""}.`;
}

export function stuckNote(flow: number[], back: boolean, inside: string[] | null): string {
  if (reached(flow, back).includes("t")) return "";
  if (inside && wall(flow, inside).limit === value(flow)) return "Flow and cut are equal, so both are optimal.";
  return "No path to <i>t</i> is left.";
}

export function opening(pushes: string[], walls: string, back: boolean): View {
  const flow = pushes.length ? pushAll(pushes) : NET.map(() => 0);
  const got = reached(flow, true);
  // Going back, the search draws the wall, unless the text names one.
  const inside = back && !walls ? (got.includes("t") ? null : got) : DOTS.filter((d) => d === "s" || walls.includes(d));
  const note = pushes.length ? stuckNote(flow, back, inside) || (pushes.length > 1 ? `${value(flow)} sent along ${pushes.length} paths.` : `Sent along ${names([...pushes[0]])}: ${value(flow)}.`) : "No flow yet.";
  return { flow, path: [], inside, back, note };
}

export function render(pushes = "", back = false, cut = ""): string {
  const v = opening(pushes.split(" ").filter(Boolean), cut, back);
  return `<div class="sq-scene" data-part="scene">${sceneSvg(v, false)}</div>
<div class="sq-scale" data-part="scale">${scaleHtml(v)}</div>
<div class="sq-foot"><p data-part="path" aria-live="polite">${pathNote(v)}</p><p data-part="wall" aria-live="polite">${wallNote(v)}</p><button type="button" name="over" disabled>${back ? "Reset" : "Clear the flow"}</button></div>`;
}
