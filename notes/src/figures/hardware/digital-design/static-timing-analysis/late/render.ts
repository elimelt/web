// The circuit, with the wires that the last change reached, and under it the
// time axis on which every edge of y lands and stays.

import { INPUTS, OPENING, STATES, WIRES, bounds, change, key, settled, type Bit, type Edge, type Input, type Inputs, type Tried, type Wire } from "./model.ts";

export interface View {
  last: Tried;
  /** key(from) + key(to) of every change made with all inputs together. */
  tried: Set<string>;
  all: boolean;
}
export const opening = (): View => ({ last: OPENING, tried: new Set([key(OPENING.from) + key(OPENING.to)]), all: false });

const W = 520;
const PINS: Record<Input, number> = { a: 58, b: 104, s: 178 };
/** Path of each wire, and where its time is written. */
const DRAWN: Record<Exclude<Wire, "y">, { d: string; at: [number, number] }> = {
  a: { d: "M52 58H88", at: [70, 50] },
  b: { d: "M52 104H206", at: [70, 96] },
  s: { d: "M52 178H418V99M226 178V121", at: [150, 170] },
  slow1: { d: "M148 58H206", at: [177, 50] },
  m1: { d: "M246 81H296M270 81V37H398", at: [334, 29] },
  slow2: { d: "M356 81H398", at: [377, 73] },
};
const ns = (e: Edge[]): string => e.map((x) => String(x.t)).join(" and ");

function mux(x: number, y: number, s: number, one: number, zero: number): string {
  const mid = (one + zero) / 2;
  const from = s ? one : zero;
  return (
    `<path class="sl-block" d="M${x} ${y - 38}L${x + 40} ${y - 24}V${y + 24}L${x} ${y + 38}Z"/>` +
    `<path class="sl-through" d="M${x} ${from}C${x + 22} ${from} ${x + 18} ${mid} ${x + 40} ${mid}"/>` +
    `<text class="sl-small" x="${x - 5}" y="${one + 14}" text-anchor="end">1</text>` +
    `<text class="sl-small" x="${x - 5}" y="${zero + 14}" text-anchor="end">0</text>` +
    `<text class="sl-small" x="${x + 24}" y="${y - 40}">1 ns</text>`
  );
}
const slow = (x: number, y: number): string =>
  `<rect class="sl-block" x="${x}" y="${y - 17}" width="60" height="34" rx="3"/><text class="sl-label" x="${x + 30}" y="${y + 5}" text-anchor="middle">3 ns</text>`;

export interface Drawn {
  live?: boolean;
  /** The wires to colour; every wire that moved, if left out. The others get a grey time. */
  only?: Wire[];
  /** Which input the first multiplexer is drawn passing. */
  first?: Bit;
}
export function circuit(to: Inputs, edges: Record<Wire, Edge[]>, { live, only = [...WIRES], first = to.s }: Drawn): string {
  const now = settled(to);
  const out = [];
  for (const w of WIRES) {
    if (w === "y") continue;
    const moved = edges[w].length > 0;
    const hit = moved && only.includes(w);
    out.push(`<path class="sl-wire" d="${DRAWN[w].d}"/>`);
    if (!moved) continue;
    const [x, y] = DRAWN[w].at;
    if (!hit) {
      out.push(`<text class="sl-aside" x="${x}" y="${y}" text-anchor="middle">at ${ns(edges[w])}</text>`);
      continue;
    }
    out.push(`<g class="sl-hit" style="--t:${edges[w][0].t}"><path class="sl-wire" d="${DRAWN[w].d}"/><text class="sl-time" x="${x}" y="${y}" text-anchor="middle">at ${ns(edges[w])}</text></g>`);
  }
  out.push(`<circle class="sl-dot" cx="270" cy="81" r="3"/><circle class="sl-dot" cx="226" cy="178" r="3"/>`);
  out.push(slow(88, 58), slow(296, 81));
  out.push(mux(206, 81, first, 58, 104), mux(398, 59, to.s, 37, 81));
  const y = edges.y;
  out.push(`<path class="sl-wire" d="M438 59H468"/>`);
  if (y.length) out.push(`<g class="sl-hit" style="--t:${y[0].t}"><path class="sl-wire" d="M438 59H468"/><text class="sl-time" x="455" y="51" text-anchor="middle">at ${ns(y)}</text></g>`);
  out.push(`<text class="sl-value" x="472" y="64">y = ${now.y}</text>`);
  for (const i of INPUTS)
    out.push(
      `<g class="sl-pin" ${live ? `role="button" tabindex="0" data-input="${i}" aria-label="Change ${i}, now ${to[i]}"` : ""}><rect x="1" y="${PINS[i] - 17}" width="51" height="34" rx="5"/>` +
        `<text class="sl-value" x="26" y="${PINS[i] + 5}" text-anchor="middle">${i} = ${to[i]}</text></g>`,
    );
  return `<svg class="sl-circuit" viewBox="0 0 ${W} 200" role="group" aria-label="Input a passes a 3 ns block, then a multiplexer that takes b when s is 0. Its output reaches a second multiplexer directly, used when s is 1, and through another 3 ns block, used when s is 0. The output is y.">${out.join("")}</svg>`;
}

export const X = (t: number): number => 30 + t * 52;
export const FLOOR = 112;
export function ruler(after: string): string {
  const out = [];
  for (let t = 0; t <= 9; t++) out.push(`<path class="sl-tick" d="M${X(t)} ${FLOOR}v5"/><text class="sl-small" x="${X(t)}" y="${FLOOR + 19}" text-anchor="middle">${t}</text>`);
  out.push(`<path class="sl-tick" d="M${X(0)} ${FLOOR}H${X(9)}"/><text class="sl-small" x="${X(0)}" y="${FLOOR + 37}">ns after ${after}</text>`);
  return out.join("");
}

function axis({ last, tried }: View): string {
  const b = bounds();
  const out = [ruler("the inputs change")];
  const lands: { t: number; now: boolean }[] = [];
  const fresh = key(last.from) + key(last.to);
  for (const k of tried) {
    const [from, to] = [k.slice(0, 3), k.slice(3)].map((c) => STATES.find((x) => key(x) === c)!);
    lands.push(...change(from, to).y.map((e) => ({ t: e.t, now: k === fresh })));
  }
  out.push(`<path class="sl-early" d="M${X(b.earliest)} ${FLOOR}V12"/><text class="sl-early" x="${X(b.earliest) + 6}" y="20">report: not before ${b.earliest}</text>`);
  out.push(`<path class="sl-late" d="M${X(b.latest)} ${FLOOR}V12"/><text class="sl-late" x="${X(b.latest) - 6}" y="20" text-anchor="end">report: settled by ${b.latest}</text>`);
  const at = new Map<number, number>();
  for (const { t, now } of lands.sort((p, q) => Number(p.now) - Number(q.now))) {
    const n = at.get(t) ?? 0;
    at.set(t, n + 1);
    const row = Math.floor(n / 5);
    const col = [0, -1, 1, -2, 2][n % 5];
    out.push(`<circle class="${now ? "sl-now" : "sl-was"}" style="--t:${t}" cx="${X(t) + col * 9}" cy="${FLOOR - 7 - row * 9}" r="3.8"/>`);
  }
  return `<svg class="sl-axis" viewBox="0 0 ${W} 152" role="img" aria-label="${lands.length === 1 ? "One change" : `${lands.length} changes`} of y on a time axis from 0 to 9 ns, ${lands.length ? `the last at ${Math.max(...lands.map((l) => l.t))} ns` : "none so far"}. The report's bounds stand at ${b.earliest} and ${b.latest} ns.">${out.join("")}</svg>`;
}

export const svg = (view: View, live: boolean): string => circuit(view.last.to, change(view.last.from, view.last.to), { live }) + axis(view);

const list = (w: string[]): string => (w.length < 2 ? w.join("") : `${w.slice(0, -1).join(", ")} and ${w.at(-1)}`);

function story({ last }: View): string {
  const { from, to } = last;
  const e = change(from, to);
  const turned = INPUTS.filter((i) => from[i] !== to[i]);
  const did = `${list(turned.map((i) => `${i} went to ${to[i]}`))}`;
  if (e.y.length) {
    const end = e.slow2.at(-1);
    const missed = to.s === 1 && from.s === 1 && end ? ` The same change came to the second multiplexer again at ${end.t}, by the slow way, and found it passing the other input.` : "";
    return `${did}, and y followed ${ns(e.y)} ns later.${missed}`;
  }
  if (turned.length === 1 && turned[0] !== "s") return `${did}. The first multiplexer was passing ${to.s ? "slowed a" : "b"}, so y never moved.`;
  return `${did}. y never moved.`;
}

const latest = (tried: Set<string>): number =>
  Math.max(0, ...[...tried].flatMap((k) => change(STATES.find((x) => key(x) === k.slice(0, 3))!, STATES.find((x) => key(x) === k.slice(3))!).y.map((e) => e.t)));

export function readout(view: View): string {
  if (view.all) return `All 56 changes tried, two or three inputs at once included. y never moved later than ${latest(view.tried)} ns.`;
  const n = view.tried.size;
  return `${story(view)} <span class="sl-tally">${n} of 56 changes tried, latest ${latest(view.tried)} ns.</span>`;
}

export function render(): string {
  const v = opening();
  return `<div data-part="drawing">${svg(v, false)}</div>
<button type="button" class="sl-all" data-part="all" disabled>Try all 56</button>
<p class="sl-readout" data-part="readout" aria-live="polite">${readout(v)}</p>`;
}
