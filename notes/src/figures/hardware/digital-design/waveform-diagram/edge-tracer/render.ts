// The gates over their waves, and in both the path from an edge back to SEL.
// The last trace over each of the two routes stays, the newer one drawn heavier.

import { type Edge, NAMES, PAGE, type Sig, simulate, trace } from "../circuit.ts";
import { px, scale, wave } from "../draw.ts";

export type Route = "upper" | "lower";
export interface State {
  upper: Edge | null;
  lower: Edge | null;
  now: Edge;
}

const ROWS: Sig[] = ["SEL", "SELN", "w0", "w1", "w2", "VN", "V"];
const TOP = 190, ROW = 30, H = 17;
const FOOT = TOP + ROWS.length * ROW;
export const s = scale(56, 474, 9, 17);
const run = simulate(PAGE, { until: 18 });
export const EDGES = run.edges.filter((e) => e.t > 9 && e.t < 17);
export const key = (e: Edge): string => `${NAMES[e.sig]}@${e.t}`;
export const find = (k: string): Edge | undefined => EDGES.find((e) => key(e) === k);

/** Which way a trace came: through the upper AND, or through the inverter and the lower one. */
export function route(e: Edge): Route | null {
  const by = trace(e).map((x) => x.sig);
  return by.includes("w0") ? "upper" : by.includes("SELN") ? "lower" : null;
}

export function press(state: State, e: Edge): State {
  const r = route(e);
  return r ? { ...state, [r]: e, now: e } : { ...state, now: e };
}

export const START: State = { upper: find("V@14")!, lower: null, now: find("V@14")! };

const verb = (e: Edge) => (e.to ? "rises" : "falls");
export function said({ now }: State): string {
  const steps = trace(now);
  if (steps.length === 1) return "SEL falls at 10. No gate drives SEL: the test bench does.";
  const n = steps.length - 1;
  return `${steps.map((e) => `<span>${NAMES[e.sig]} ${verb(e)} at ${e.t}</span>`).join(" ← ")}. <b>${n} gate${n > 1 ? "s" : ""}.</b>`;
}

const middle = (e: Edge): [number, number] => [s.x(e.t), TOP + ROWS.indexOf(e.sig) * ROW + H / 2];

// ---- The gates

const and = (y: number) => `<path class="et-gate" d="M154 ${y - 18}h20a18 18 0 0 1 0 36h-20Z"/>`;
const not = (x: number, y: number) => `<path class="et-gate" d="M${x} ${y - 10}l18 10l-18 10Z"/><circle class="et-gate" cx="${x + 22}" cy="${y}" r="3.5"/>`;

/** Each stretch of wire, by the signal on it. SEL has a stem and two branches. */
const WIRES: [Sig, string, Route | null][] = [
  ["SEL", "M34 54H58", null],
  ["SEL", "M58 54H154", "upper"],
  ["SEL", "M58 54V126H76", "lower"],
  ["SELN", "M101.5 126H154", null],
  ["w0", "M192 45H222V80H253", null],
  ["w1", "M192 135H222V100H253", null],
  ["w2", "M294 90H318", null],
  ["VN", "M343.5 90H384", null],
  ["V", "M409.5 90H440", null],
];

function schematic(state: State): string {
  const order: Route[] = route(state.now) === "upper" ? ["lower", "upper"] : ["upper", "lower"];
  const lit = order.flatMap((r) => {
    const e = state[r];
    if (!e) return [];
    const on = trace(e).map((x) => x.sig);
    return WIRES.filter(([sig, , branch]) => on.includes(sig) && (!branch || branch === r)).map(([sig, d]) => `<path class="et-hot ${r}${e === state.now ? "" : " old"}" style="--i:${on.indexOf(sig)}" d="${d}"/>`);
  });
  const label = (x: number, y: number, t: string, a = "middle") => `<text class="wf-name" x="${x}" y="${y}" text-anchor="${a}">${t}</text>`;
  return `<rect class="et-box" x="146" y="14" width="206" height="152" rx="5"/><text class="et-aoi" x="345" y="158">AOI</text>
${WIRES.map(([, d]) => `<path class="et-wire" d="${d}"/>`).join("")}<path class="et-wire" d="M130 36H154M130 144H154"/>${lit.join("")}<circle class="et-dot" cx="58" cy="54" r="2.8"/>
${and(45)}${and(135)}<path class="et-gate" d="M246 68Q260 90 246 112Q280 112 294 90Q280 68 246 68Z"/>${not(76, 126)}${not(318, 90)}${not(384, 90)}
${label(0, 58, "SEL", "start")}${label(126, 40, "I=1", "end")}${label(126, 149, "J=1", "end")}${label(124, 119, "SELN")}${label(228, 62, "w[0]", "start")}${label(228, 128, "w[1]", "start")}${label(313, 74, "w[2]")}${label(364, 80, "VN")}${label(446, 94, "V", "start")}`;
}

// ---- The waves

function hops(state: State, r: Route): string {
  const e = state[r];
  if (!e) return "";
  const steps = trace(e);
  const old = e === state.now ? "" : " old";
  return steps.map((x, i) => {
    const [ax, ay] = middle(x);
    const mark = `<path class="et-mark ${r}${old}" style="--i:${i}" d="M${px(ax)} ${px(ay - H / 2)}v${H}"/>`;
    const to = steps[i + 1];
    if (!to) return mark;
    const [bx, by] = middle(to);
    const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
    const tip = [bx - ux * 4, by - uy * 4], back = [bx - ux * 13, by - uy * 13];
    return `${mark}<path class="et-hop ${r}${old}" style="--i:${i}" d="M${px(ax + ux * 3)} ${px(ay + uy * 3)}L${px(back[0])} ${px(back[1])}"/><path class="et-tip ${r}${old}" style="--i:${i}" d="M${px(tip[0])} ${px(tip[1])}L${px(back[0] - uy * 4)} ${px(back[1] + ux * 4)}L${px(back[0] + uy * 4)} ${px(back[1] - ux * 4)}Z"/>`;
  }).join("");
}

export function drawing(state: State): string {
  const rows = ROWS.map((r, i) => `<text class="wf-name" x="0" y="${TOP + i * ROW + 13}">${NAMES[r]}</text>${wave(run, r, s, TOP + i * ROW, H)}`);
  const ticks = [10, 11, 12, 13, 14, 15, 16].map((t) => `<path class="et-grid" d="M${px(s.x(t))} ${TOP - 4}V${FOOT - 6}"/><text class="wf-ns" x="${px(s.x(t))}" y="${FOOT + 10}">${t}${t === 10 ? " ns" : ""}</text>`);
  const [a, b] = [s.x(14), s.x(15)];
  const older: Route = route(state.now) === "upper" ? "lower" : "upper";
  const newer: Route = older === "upper" ? "lower" : "upper";
  return `${schematic(state)}<rect class="wf-wrong" x="${px(a)}" y="${TOP + 6 * ROW - 4}" width="${px(b - a)}" height="${H + 8}"/>${ticks.join("")}${rows.join("")}${hops(state, older)}${hops(state, newer)}`;
}

const buttons = () => EDGES.map((e) => {
  const [x, y] = middle(e);
  return `<g class="et-edge" role="button" tabindex="0" data-edge="${key(e)}" aria-label="${NAMES[e.sig]} ${verb(e)} at ${e.t} ns"><rect x="${px(x - 25)}" y="${y - 15}" width="50" height="30" rx="4"/><circle cx="${px(x)}" cy="${y}" r="3.4"/></g>`;
}).join("");

export function render(state: State = START): string {
  return `<svg viewBox="0 0 480 ${FOOT + 16}"><g data-part="drawing">${drawing(state)}</g>${buttons()}</svg><p class="et-said" data-part="said" aria-live="polite">${said(state)}</p>`;
}
