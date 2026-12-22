// Markup for the augmenting-path figure. The reader builds each augmenting
// path in the residual graph by choosing arcs out of the path's last vertex,
// then pushes its bottleneck. The path that breadth-first search would take is
// drawn under the arcs for comparison. When no s-t path remains, the source
// side of the minimum cut is shaded. The build renders the starting state
// (no flow) with every control disabled; the client redraws the same parts
// with these functions.

import { esc } from "../../shared/format";
import {
  INF,
  arcHead,
  arcTail,
  bfsPath,
  bottleneck,
  cutOf,
  extensions,
  flowValue,
  isAugmenting,
  pathVertices,
  preset,
  residual,
  run,
  type Arc,
  type Net,
  type Preset,
} from "./model";

export interface Props {
  preset?: string;
}

export interface State {
  preset: Preset;
  flow: number[];
  /** The path being built, from s. */
  path: Arc[];
  /** Augmentations pushed so far. */
  count: number;
  /** Maximum flow value and Edmonds-Karp's augmentations from zero. */
  max: number;
  ekFromZero: number;
  /** True once the script drives the figure: arcs become focusable buttons. */
  live: boolean;
}

export function initialState(props: Props = {}): State {
  const p = preset(props.preset);
  const r = run(p.net);
  return { preset: p, flow: p.net.edges.map(() => 0), path: [], count: 0, max: r.value, ekFromZero: r.augments.length, live: false };
}

const W = 600;
const PAD_X = 28;
const PAD_Y = 30;
const R = 15;
/** Font sizes in SVG units on desktop and on a phone (style.scss). */
export const FONT = { label: [13, 22], name: [13, 20] };

function point(p: Preset, i: number): [number, number] {
  const [x, y] = p.net.xy[i];
  return [PAD_X + x * (W - 2 * PAD_X), PAD_Y + y * (p.height - 2 * PAD_Y)];
}

const cap = (c: number) => (c >= INF / 2 ? "∞" : String(c));
const arcKey = (a: Arc) => `${a.e}:${a.dir}`;
export const arcName = (net: Net, a: Arc) => `${net.names[arcTail(net, a)]} → ${net.names[arcHead(net, a)]}`;
const edgeName = (net: Net, e: number) => `${net.names[net.edges[e][0]]} → ${net.names[net.edges[e][1]]}`;
const f1 = (x: number) => x.toFixed(1);

/** Segment from u to v shifted `off` units to the right of its direction, trimmed at the circles. */
function segment(p: Preset, u: number, v: number, off: number) {
  const [x1, y1] = point(p, u);
  const [x2, y2] = point(p, v);
  const len = Math.hypot(x2 - x1, y2 - y1);
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const nx = -uy;
  const ny = ux;
  return { sx: x1 + ux * (R + 2) + nx * off, sy: y1 + uy * (R + 2) + ny * off, tx: x2 - ux * (R + 3) + nx * off, ty: y2 - uy * (R + 3) + ny * off, ux, uy, nx, ny };
}

/** An arrow from vertex u to vertex v, with an optional label beside its middle. */
function arrow(p: Preset, u: number, v: number, off: number, label: string): string {
  const { sx, sy, tx, ty, ux, uy, nx, ny } = segment(p, u, v, off);
  const bx = tx - ux * 9;
  const by = ty - uy * 9;
  let out = `<line class="ap-hit" x1="${f1(sx)}" y1="${f1(sy)}" x2="${f1(tx)}" y2="${f1(ty)}"/>`;
  out += `<line x1="${f1(sx)}" y1="${f1(sy)}" x2="${f1(tx - ux * 7)}" y2="${f1(ty - uy * 7)}"/>`;
  out += `<polygon points="${f1(tx)},${f1(ty)} ${f1(bx + nx * 4.5)},${f1(by + ny * 4.5)} ${f1(bx - nx * 4.5)},${f1(by - ny * 4.5)}"/>`;
  if (label) out += `<text class="ap-label" x="${f1((sx + tx) / 2 + nx * 12)}" y="${f1((sy + ty) / 2 + ny * 12 + 4)}" text-anchor="middle">${esc(label)}</text>`;
  return out;
}

export function isDone(state: State): boolean {
  return bfsPath(state.preset.net, state.flow) === null;
}

export const pathComplete = (state: State) => isAugmenting(state.preset.net, state.flow, state.path);

export function chart(state: State): string {
  const p = state.preset;
  const net = p.net;
  const flow = state.flow;
  const ghost = bfsPath(net, flow);
  const done = ghost === null;
  const { reach, cut } = cutOf(net, flow);
  const cutEdges = new Set(done ? cut : []);
  const onPath = new Map(state.path.map((a, i) => [arcKey(a), i]));
  const avail = new Set(extensions(net, flow, state.path).map(arcKey));
  const delta = pathComplete(state) ? bottleneck(net, flow, state.path) : -1;
  const halos = (ghost ?? []).map((a) => {
    const { sx, sy, tx, ty } = segment(p, arcTail(net, a), arcHead(net, a), 5);
    return `<line class="ap-ghost" x1="${f1(sx)}" y1="${f1(sy)}" x2="${f1(tx)}" y2="${f1(ty)}"/>`;
  });
  const back: string[] = [];
  const front: string[] = [];
  net.edges.forEach(([u, v], e) => {
    for (const dir of [1, -1] as const) {
      const a: Arc = { e, dir };
      const res = residual(net, flow, a);
      if (res <= 0) continue;
      const k = arcKey(a);
      const path = onPath.has(k);
      const can = avail.has(k);
      const cls = ["ap-arc", dir === 1 ? "ap-forward" : "ap-backward", path ? "ap-on-path" : "", can ? "ap-avail" : "", path && res === delta ? "ap-bottleneck" : "", dir === 1 && cutEdges.has(e) ? "ap-cut" : ""].filter(Boolean).join(" ");
      const label = res >= INF / 2 ? "" : cap(res);
      let attrs = "";
      if (path || can) {
        const what = path ? `Cut the path back to before ${arcName(net, a)}` : `Extend the path along ${arcName(net, a)}${dir === -1 ? ", a backward arc" : ""}, residual capacity ${cap(res)}`;
        attrs = ` data-arc="${k}" role="button" aria-label="${esc(what)}" ${state.live ? 'tabindex="0"' : 'aria-disabled="true"'}`;
      }
      (path || can ? front : back).push(`<g class="${cls}"${attrs}>${arrow(p, arcTail(net, a), arcHead(net, a), 5, label)}</g>`);
    }
    if (done && cutEdges.has(e) && residual(net, flow, { e, dir: 1 }) <= 0) {
      back.push(`<g class="ap-arc ap-saturated ap-cut">${arrow(p, u, v, 5, "")}</g>`);
    }
  });
  const ends = pathVertices(net, state.path);
  const nodes = net.names.map((name, i) => {
    const [x, y] = point(p, i);
    const cls = ["ap-node", done && reach[i] ? "ap-reach" : "", i === net.s || i === net.t ? "ap-terminal" : "", !done && i === ends[ends.length - 1] ? "ap-end" : ""].filter(Boolean).join(" ");
    return `<g class="${cls}"><circle cx="${x}" cy="${y}" r="${R}"/><text class="ap-name" x="${x}" y="${y + 4.5}" text-anchor="middle">${esc(name)}</text></g>`;
  });
  const aria = done
    ? `Residual graph of a maximum flow of value ${flowValue(net, flow)}; the source side of the minimum cut is shaded.`
    : `Residual graph after ${state.count} augmentations, flow value ${flowValue(net, flow)}. Arcs out of ${net.names[ends[ends.length - 1]]} can extend the path.`;
  return `<svg class="ap-svg" viewBox="0 0 ${W} ${p.height}" role="group" aria-label="${esc(aria)}">${halos.join("")}${back.join("")}${front.join("")}${nodes.join("")}</svg>`;
}

export function tally(state: State): string {
  const net = state.preset.net;
  const ek = run(net, 10_000, state.flow).augments.length;
  const more = isDone(state) ? "" : `<span>Edmonds-Karp from this flow <b>${ek}</b> more</span>`;
  return `<span>augmentations <b>${state.count}</b></span><span>flow value <b>${flowValue(net, state.flow)}</b> of ${state.max}</span><span>Edmonds-Karp from zero <b>${state.ekFromZero}</b></span>${more}`;
}

function matchingText(state: State): string {
  const p = state.preset;
  const sides = p.sides;
  if (!sides) return "";
  const net = p.net;
  const { reach } = cutOf(net, state.flow);
  const matched = net.edges.map(([u, v], e) => (sides.x.includes(u) && sides.y.includes(v) && state.flow[e] > 0 ? `${net.names[u]}–${net.names[v]}` : "")).filter(Boolean);
  const cover = [...sides.x.filter((v) => !reach[v]), ...sides.y.filter((v) => reach[v])].map((v) => net.names[v]);
  return ` The ${matched.length} middle edges with flow, ${matched.join(", ")}, are a maximum matching. The cut's X vertices on the t side and Y vertices on the s side, {${cover.join(", ")}}, form a vertex cover of the same size ${cover.length}, as Kőnig's theorem states.`;
}

export function status(state: State): string {
  const net = state.preset.net;
  const flow = state.flow;
  const N = (v: number) => net.names[v];
  if (isDone(state)) {
    const { reach, cut, cutCapacity } = cutOf(net, flow);
    const side = net.names.filter((_, i) => reach[i]);
    const edges = cut.map((e) => `${edgeName(net, e)} (${cap(net.edges[e][2])})`);
    const text = `No augmenting path remains. Breadth-first search from s reaches only {${side.join(", ")}}, shaded. The edges leaving that set, ${edges.join(" and ")}, have total capacity ${cutCapacity}, equal to the flow value ${flowValue(net, flow)}, so the flow is maximum and the cut is minimum. It took ${state.count} augmentation${state.count === 1 ? "" : "s"}; Edmonds-Karp takes ${state.ekFromZero}.`;
    return esc(text + matchingText(state));
  }
  const verts = pathVertices(net, state.path).map(N);
  if (pathComplete(state)) {
    const delta = bottleneck(net, flow, state.path);
    const at = state.path.filter((a) => residual(net, flow, a) === delta).map((a) => arcName(net, a));
    const backs = state.path.filter((a) => a.dir === -1);
    const cancel = backs.length ? ` Pushing along ${backs.map((a) => arcName(net, a)).join(" and ")} cancels flow on ${backs.map((a) => edgeName(net, a.e)).join(" and ")}.` : "";
    return esc(`Augmenting path ${verts.join(" → ")}, ${state.path.length} arcs. Its bottleneck is ${delta}, on ${at.join(" and ")}.${cancel}`);
  }
  const end = verts[verts.length - 1];
  if (!state.path.length) return esc(`${state.count ? `Flow value ${flowValue(net, flow)}. ` : "No flow yet, so the residual graph is the network itself. "}Choose an arc out of s to start an augmenting path; the shaded band is the path breadth-first search takes.`);
  if (!extensions(net, flow, state.path).length) return esc(`Path ${verts.join(" → ")} is stuck: no arc with residual capacity leaves ${end} for a vertex not on the path. Choose an arc of the path to cut it back.`);
  return esc(`Path ${verts.join(" → ")}. Choose an arc out of ${end}.`);
}

export function pushLabel(state: State): string {
  return pathComplete(state) ? `Push ${bottleneck(state.preset.net, state.flow, state.path)}` : "Push";
}

export function render(props: Props = {}): string {
  const state = initialState(props);
  const p = state.preset;
  const infinite = p.net.edges.some(([, , c]) => c >= INF / 2) ? " Arcs without a number have infinite residual capacity." : "";
  return `<figure class="augp" data-preset="${esc(p.id)}">
<div class="ap-chart" data-part="chart">${chart(state)}</div>
<p class="ap-status" data-part="status" aria-live="polite">${status(state)}</p>
<div class="ap-actions">
<button type="button" name="push" disabled>${pushLabel(state)}</button>
<button type="button" name="bfs" disabled>Take the BFS path</button>
<button type="button" name="undo" disabled>Undo push</button>
<button type="button" name="reset" disabled>Start over</button>
</div>
<p class="ap-tally" data-part="tally">${tally(state)}</p>
<p class="ap-key"><span><i class="ap-key-avail"></i>arc that extends the path</span><span><i class="ap-key-path"></i>path so far</span><span><i class="ap-key-back"></i>backward arc</span><span><i class="ap-key-ghost"></i>BFS path</span><span><i class="ap-key-reach"></i>reachable from s at the end</span><span><i class="ap-key-cut"></i>cut edge</span></p>
<figcaption>The Ford-Fulkerson method computed in the browser. Numbers are residual capacities.${infinite} Choosing an arc of the path cuts the path back to before it.</figcaption>
</figure>`;
}
