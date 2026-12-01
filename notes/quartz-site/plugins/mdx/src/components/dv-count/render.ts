// Markup for the count-to-infinity figure. The build renders the converged
// state before the failure, with the whole run's metric trace drawn faintly,
// so the page shows the result before the script loads; the client redraws the same parts with these
// functions as the reader steps through the rounds or changes the rule.

import { esc } from "../../shared/format";
import { INF, loopAt, preset, run, type Change, type Preset, type Rule, type Run } from "./model";

export interface Props {
  preset?: string;
  rule?: string;
}

export interface State {
  preset: Preset;
  rule: Rule;
  run: Run;
  step: number;
}

const RULES: [Rule, string][] = [
  ["none", "No rule"],
  ["split", "Split horizon"],
  ["poison", "Poisoned reverse"],
];

export const asRule = (r?: string): Rule => (r === "split" || r === "poison" ? r : "none");

export function initialState(props: Props = {}): State {
  const p = preset(props.preset);
  const rule = asRule(props.rule);
  const r = run(p.graph, rule);
  return { preset: p, rule, run: r, step: 0 };
}

export function setRule(state: State, rule: Rule): void {
  state.rule = rule;
  state.run = run(state.preset.graph, rule);
  state.step = Math.min(state.step, state.run.states.length - 1);
}

const W = 600;
const PAD_X = 40;
const PAD_Y = 30;
const R = 17;
const f1 = (x: number) => x.toFixed(1);
/** Series colors for the routers, in index order (the destination has none). */
const SERIES = ["var(--fig-blue)", "var(--fig-orange)", "var(--fig-green)", "var(--fig-purple)"];

function point(p: Preset, i: number): [number, number] {
  const [x, y] = p.xy[i];
  return [PAD_X + x * (W - 2 * PAD_X), PAD_Y + y * (p.height - 2 * PAD_Y)];
}

const isCut = (p: Preset, u: number, v: number) => {
  const [a, b] = p.graph.cut;
  return (u === a && v === b) || (u === b && v === a);
};

const metricText = (m: number) => (m >= INF ? "16 (∞)" : String(m));

function colorOf(p: Preset, v: number): string {
  let k = 0;
  for (let i = 0; i < v; i++) if (i !== p.graph.dest) k++;
  return SERIES[k % SERIES.length];
}

export function chart(state: State): string {
  const p = state.preset;
  const g = p.graph;
  const s = state.run.states[state.step];
  const failed = state.step >= 1;
  const loop = new Set(loopAt(g, s));
  const out: string[] = [];
  // links
  g.adj.forEach((ns, u) => {
    for (const v of ns) {
      if (v < u) continue;
      const [x1, y1] = point(p, u);
      const [x2, y2] = point(p, v);
      const cut = failed && isCut(p, u, v);
      out.push(`<line class="dv-link${cut ? " dv-cut" : ""}" x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}"/>`);
      if (cut) {
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        out.push(`<path class="dv-x" d="M${f1(mx - 7)},${f1(my - 7)}L${f1(mx + 7)},${f1(my + 7)}M${f1(mx - 7)},${f1(my + 7)}L${f1(mx + 7)},${f1(my - 7)}"/>`);
      }
    }
  });
  // next-hop arrows for routes with a finite metric
  s.hop.forEach((h, v) => {
    if (h === null || s.metric[v] >= INF) return;
    const [x1, y1] = point(p, v);
    const [x2, y2] = point(p, h);
    const len = Math.hypot(x2 - x1, y2 - y1);
    const ux = (x2 - x1) / len;
    const uy = (y2 - y1) / len;
    const nx = -uy;
    const ny = ux;
    const off = 6;
    const sx = x1 + ux * (R + 2) + nx * off;
    const sy = y1 + uy * (R + 2) + ny * off;
    const tx = x2 - ux * (R + 3) + nx * off;
    const ty = y2 - uy * (R + 3) + ny * off;
    const bx = tx - ux * 9;
    const by = ty - uy * 9;
    const cls = `dv-hop${loop.has(v) ? " dv-loop" : ""}`;
    out.push(`<g class="${cls}"><line x1="${f1(sx)}" y1="${f1(sy)}" x2="${f1(bx)}" y2="${f1(by)}"/><polygon points="${f1(tx)},${f1(ty)} ${f1(bx + nx * 4.5)},${f1(by + ny * 4.5)} ${f1(bx - nx * 4.5)},${f1(by - ny * 4.5)}"/></g>`);
  });
  // routers
  p.names.forEach((name, v) => {
    const [x, y] = point(p, v);
    const dest = v === g.dest;
    const m = s.metric[v];
    const cls = `dv-node${dest ? " dv-dest" : ""}${!dest && m >= INF ? " dv-unreach" : ""}${loop.has(v) ? " dv-loop" : ""}`;
    const stroke = dest ? "" : ` style="stroke:${colorOf(p, v)}"`;
    const left = p.labelAt[v] === "left";
    const lx = left ? x - R - 8 : x;
    const ly = left ? y + 5 : y + R + 18;
    const label = dest ? "destination" : metricText(m);
    out.push(`<g class="${cls}"><circle cx="${f1(x)}" cy="${f1(y)}" r="${R}"${stroke}/><text class="dv-name" x="${f1(x)}" y="${f1(y + 5)}" text-anchor="middle">${esc(name)}</text><text class="dv-metric" x="${f1(lx)}" y="${f1(ly)}" text-anchor="${left ? "end" : "middle"}">${esc(label)}</text></g>`);
  });
  const aria = `${stateTitle(state)}. ${p.names
    .map((name, v) => (v === g.dest ? "" : `${name}: metric ${s.metric[v]}${s.hop[v] !== null && s.metric[v] < INF ? ` via ${p.names[s.hop[v] as number]}` : ""}`))
    .filter(Boolean)
    .join("; ")}.`;
  return `<svg class="dv-svg" viewBox="0 0 ${W} ${p.height}" role="img" aria-label="${esc(aria)}">${out.join("")}</svg>`;
}

const CH = 170;
const CL = 36;
const CR = 14;
const CT = 12;
const CB = 26;

/** Metric of every router against the round, with the current step marked. */
export function trace(state: State): string {
  const p = state.preset;
  const g = p.graph;
  const states = state.run.states;
  const last = Math.max(states.length - 1, 1);
  const x = (k: number) => CL + (k / last) * (W - CL - CR);
  const y = (m: number) => CT + (1 - m / INF) * (CH - CT - CB);
  const out: string[] = [];
  for (const m of [0, 4, 8, 12, 16]) {
    out.push(`<line class="dv-grid${m === INF ? " dv-inf" : ""}" x1="${CL}" x2="${W - CR}" y1="${f1(y(m))}" y2="${f1(y(m))}"/><text class="dv-tick" x="${CL - 6}" y="${f1(y(m) + 4)}" text-anchor="end">${m}</text>`);
  }
  const every = last > 30 ? 10 : last > 12 ? 5 : last > 6 ? 2 : 1;
  for (let k = 1; k <= last; k++) {
    if ((k - 1) % every !== 0 && k !== last) continue;
    out.push(`<text class="dv-tick" x="${f1(x(k))}" y="${CH - 8}" text-anchor="middle">${k - 1}</text>`);
  }
  out.push(`<line class="dv-now" x1="${f1(x(state.step))}" x2="${f1(x(state.step))}" y1="${CT - 4}" y2="${CH - CB + 2}"/>`);
  // later series are drawn thinner on top, so lines that coincide stay visible
  let series = 0;
  p.names.forEach((_, v) => {
    if (v === g.dest) return;
    const width = Math.max(1.5, 4.5 - 1.25 * series++);
    const pts = states.slice(0, state.step + 1).map((s, k) => `${f1(x(k))},${f1(y(s.metric[v]))}`);
    const ghost = states.map((s, k) => `${f1(x(k))},${f1(y(s.metric[v]))}`);
    out.push(`<polyline class="dv-ghost" style="stroke:${colorOf(p, v)}" points="${ghost.join(" ")}"/>`);
    out.push(`<polyline class="dv-line" style="stroke:${colorOf(p, v)};stroke-width:${width}" points="${pts.join(" ")}"/>`);
  });
  const aria = `Metric to ${p.names[g.dest]} of each router by round; the run settles after ${state.run.rounds} rounds.`;
  return `<svg class="dv-trace" viewBox="0 0 ${W} ${CH}" role="img" aria-label="${esc(aria)}">${out.join("")}</svg>`;
}

export function legend(state: State): string {
  const p = state.preset;
  return p.names
    .map((name, v) => (v === p.graph.dest ? "" : `<span><i style="background:${colorOf(p, v)}"></i>${esc(name)}</span>`))
    .filter(Boolean)
    .join("");
}

export function stateTitle(state: State): string {
  if (state.step === 0) return "Before the failure";
  if (state.step === 1) return "Link fails";
  return `After round ${state.step - 1}`;
}

function describe(p: Preset, c: Change): string {
  const n = (v: number | null) => (v === null ? "" : p.names[v]);
  const me = n(c.node);
  if (c.reason === "cut") return `${me} detects that its link to ${n(c.oldHop)} is down and marks ${n(p.graph.dest)} unreachable (16).`;
  if (c.reason === "timeout") return `${me}'s route via ${n(c.oldHop)} has not been refreshed for 6 rounds (180 s) and times out.`;
  if (c.reason === "next-hop") {
    return c.newMetric >= INF
      ? `${me} hears 16 from its next hop ${n(c.from)} and marks ${n(p.graph.dest)} unreachable.`
      : `${me} hears ${c.newMetric - 1} from its next hop ${n(c.from)} and must accept it: metric ${c.oldMetric} → ${c.newMetric}.`;
  }
  return `${me} hears ${c.newMetric - 1} from ${n(c.from)}, better than its ${c.oldMetric}, and adopts ${c.newMetric} via ${n(c.from)}.`;
}

export function narration(state: State): string {
  const p = state.preset;
  const g = p.graph;
  const r = state.run;
  const [a, b] = g.cut;
  if (state.step === 0) {
    return `Converged: each router holds its shortest hop count to ${p.names[g.dest]}, and the arrows point to its next hop. Step forward to fail ${p.names[a]}–${p.names[b]}.`;
  }
  const changes = r.changes[state.step];
  let text = changes.length ? changes.map((c) => describe(p, c)).join(" ") : "Nothing changes this round; a route is waiting to time out.";
  const loop = loopAt(g, r.states[state.step]);
  if (loop.length) text += ` Routing loop: ${loop.map((v) => p.names[v]).join(", ")} forward toward each other.`;
  if (state.step === r.states.length - 1) {
    text += ` Settled after ${r.rounds} round${r.rounds === 1 ? "" : "s"}, about ${r.rounds * 30} s of 30 s periodic updates.`;
  }
  return text;
}

export function tally(state: State): string {
  const r = state.run;
  const loops = r.states.filter((s) => loopAt(state.preset.graph, s).length > 0).length;
  return `<span>${esc(stateTitle(state))}</span><span>settles after <b>${r.rounds}</b> round${r.rounds === 1 ? "" : "s"} (≈ ${r.rounds * 30} s)</span><span>rounds with a loop <b>${loops}</b></span>`;
}

export function stepLabel(state: State): string {
  return `${state.step} / ${state.run.states.length - 1}`;
}

export function render(props: Props = {}): string {
  const state = initialState(props);
  const p = state.preset;
  const rules = RULES.map(([id, label]) => `<button type="button" name="rule-${id}" aria-pressed="${id === state.rule}" disabled>${label}</button>`).join("");
  return `<figure class="dv" data-preset="${esc(p.id)}" data-rule="${state.rule}">
<div class="dv-rules" role="group" aria-label="Split-horizon rule">${rules}</div>
<div class="dv-chart" data-part="chart">${chart(state)}</div>
<div class="dv-steps">
<button type="button" name="first" aria-label="Before the failure" disabled>⏮</button>
<button type="button" name="prev" aria-label="Previous round" disabled>◀</button>
<button type="button" name="next" aria-label="Next round" disabled>▶</button>
<button type="button" name="last" aria-label="Last round" disabled>⏭</button>
<output name="step">${stepLabel(state)}</output>
<span class="dv-tally" data-part="tally">${tally(state)}</span>
</div>
<p class="dv-narration" data-part="narration" aria-live="polite">${narration(state)}</p>
<div class="dv-trace-wrap" data-part="trace">${trace(state)}</div>
<p class="dv-key"><span class="dv-legend" data-part="legend">${legend(state)}</span><span class="dv-keynote">metric to ${esc(p.names[p.graph.dest])} by round; 16 is unreachable</span></p>
</figure>`;
}
