// Markup for the multiplexer glitch figure: the gate-level MUX with a delay
// badge on every gate and an optional consensus gate, and the waveforms that
// model.ts simulates for those delays. The build renders the unit-delay
// circuit with its controls disabled; the client redraws the same parts.

import { END, GATE_IDS, glitches, RISE, settle, simulate, UNIT, type Delays, type GateId, type Run, type Sig } from "./model";

export interface Props {
  delays?: unknown;
  consensus?: unknown;
}

export interface State {
  delays: Delays;
  consensus: boolean;
}

/** delays="1111111" in the order g1 a1 a2 a3 o1 n1 g3. */
export function initial(props: Props = {}): State {
  const d = String(props.delays ?? "");
  const delays = { ...UNIT };
  if (/^[1-3]{7}$/.test(d)) GATE_IDS.forEach((id, i) => (delays[id] = Number(d[i])));
  return { delays, consensus: String(props.consensus) === "true" };
}

const enc = (s: State) => GATE_IDS.map((id) => s.delays[id]).join("");

function badge(id: GateId, x: number, y: number, s: State, live: boolean, name: string): string {
  const d = s.delays[id];
  const attrs = live ? `tabindex="0" aria-disabled="false"` : `tabindex="-1" aria-disabled="true"`;
  return `<g class="gm-badge" data-gate="${id}" role="button" ${attrs} aria-label="${name} delay ${d} ns. Press to change, 1 to 3 ns"><rect x="${x - 19}" y="${y - 10}" width="38" height="20" rx="10"/><text x="${x}" y="${y}">${d} ns</text></g>`;
}

const and = (x: number, y: number, h: number, cls = "gm-gate") => `<path class="${cls}" d="M${x},${y} h${45 - h / 2} a${h / 2},${h / 2} 0 0 1 0,${h} h-${45 - h / 2} Z"/>`;
const not = (x: number, y: number) => `<path class="gm-gate" d="M${x},${y - 11} L${x + 22},${y} L${x},${y + 11} Z"/><circle class="gm-gate" cx="${x + 26}" cy="${y}" r="4"/>`;
const w = (d: string, cls = "") => `<path class="gm-w ${cls}" d="${d}"/>`;
const dot = (x: number, y: number) => `<circle class="gm-dot" cx="${x}" cy="${y}" r="2.8"/>`;
const lab = (x: number, y: number, t: string, anchor = "start") => `<text class="gm-lab" x="${x}" y="${y}" text-anchor="${anchor}">${t}</text>`;

export function schematic(s: State, live: boolean): string {
  const c = s.consensus;
  const p: string[] = [];
  // input buses: I at x=30, SEL at x=56, J at x=82
  p.push(lab(24, 11, "I", "middle"), lab(56, 11, "SEL", "middle"), lab(88, 11, "J", "middle"));
  p.push(w("M24,16 V30 H170"), dot(24, 30), w("M56,16 V154 H100"), w("M56,54 H170"), dot(56, 54));
  p.push(w("M88,16 V178 H170"));
  p.push(w("M24,30 V97 H170", c ? "" : "gm-off"), w("M88,113 H170", c ? "" : "gm-off"));
  if (c) p.push(dot(24, 97), dot(88, 113));
  // g1 and SELN
  p.push(not(100, 154), w("M130,154 H170"), lab(146, 148, "SELN", "middle"));
  // AND gates
  p.push(and(170, 18, 48), and(170, 142, 48), and(170, 85, 40, c ? "gm-gate" : "gm-gate gm-ghost"));
  // to the OR
  p.push(w("M215,42 H234 V84 H262"), w("M215,166 H234 V126 H262"), w("M215,105 H264", c ? "" : "gm-off"));
  p.push(lab(219, 36, "w[0]"), lab(219, 182, "w[1]"), c ? lab(219, 100, "w[3]") : "");
  p.push(`<path class="gm-gate" d="M250,70 Q275,105 250,140 Q295,140 312,105 Q295,70 250,70 Z"/>`);
  p.push(w("M312,105 H322"), not(322, 105), w("M352,105 H364"), lab(330, 86, "w[2]", "end"), lab(356, 100, "VN", "middle"));
  p.push(not(364, 105), w("M394,105 H432"), lab(432, 98, "V", "end"));
  // delay badges: inside the AND and OR bodies, above the inverters
  p.push(badge("a1", 197, 42, s, live, "AND w[0]"), badge("a2", 197, 166, s, live, "AND w[1]"), badge("o1", 283, 105, s, live, "OR w[2]"));
  p.push(badge("g1", 111, 132, s, live, "Inverter SELN"), badge("n1", 333, 128, s, live, "Inverter VN"), badge("g3", 380, 76, s, live, "Inverter V"));
  if (c) p.push(badge("a3", 197, 105, s, live, "Consensus AND w[3]"));
  const attrs = live ? `tabindex="0" aria-disabled="false"` : `tabindex="-1" aria-disabled="true"`;
  p.push(`<g class="gm-add" data-add="consensus" role="switch" aria-checked="${c}" ${attrs} aria-label="Consensus term I and J into the OR"><rect x="${c ? 108 : 124}" y="${c ? 70 : 92}" width="${c ? 42 : 64}" height="22" rx="4"/><text x="${c ? 129 : 156}" y="${c ? 81 : 103}">${c ? "remove" : "+ I·J term"}</text></g>`);
  return p.join("");
}

const ROWS: [Sig, string][] = [
  ["SEL", "SEL"],
  ["SELN", "SELN"],
  ["w0", "w[0]"],
  ["w1", "w[1]"],
  ["w3", "w[3]"],
  ["w2", "w[2]"],
  ["VN", "VN"],
  ["V", "V"],
];
const T0 = -2;
const LX = 46;
const WX = 440;
export const tx = (t: number) => LX + ((t - T0) / (END - T0)) * (WX - LX - 4);
const RH = 22;

export function rowsFor(_s: State): [Sig, string][] {
  return ROWS;
}

export function wavesHeight(s: State): number {
  return 26 + RH * rowsFor(s).length;
}

export function waves(s: State, run: Run): string {
  const rows = rowsFor(s);
  const p: string[] = [];
  const H = wavesHeight(s);
  for (let t = 0; t <= END; t += 4) {
    p.push(`<line class="gm-grid" x1="${tx(t)}" x2="${tx(t)}" y1="4" y2="${H - 18}"/><text class="gm-tick" x="${tx(t)}" y="${H - 5}">${t}</text>`);
  }
  p.push(`<text class="gm-tick" x="${LX - 6}" y="${H - 5}" text-anchor="end">ns</text>`);
  for (const t of [0, RISE]) p.push(`<line class="gm-edge" x1="${tx(t)}" x2="${tx(t)}" y1="4" y2="${H - 18}"/>`);
  const bad = glitches(run);
  for (const [a, b] of bad) p.push(`<rect class="gm-glitch" x="${tx(a)}" y="4" width="${tx(b) - tx(a)}" height="${H - 22}"/>`);
  rows.forEach(([sig, name], i) => {
    const y0 = 10 + i * RH;
    const hi = y0 + 2;
    const lo = y0 + RH - 8;
    const wv = run.waves[sig];
    let x = wv.init;
    let d = `M${tx(T0)},${x ? hi : lo}`;
    for (const [t, v] of wv.changes) {
      d += ` H${tx(t).toFixed(1)} V${v ? hi : lo}`;
      x = v;
    }
    d += ` H${tx(END)}`;
    const off = sig === "w3" && !s.consensus;
    p.push(`<text class="gm-sig${off ? " gm-sig-off" : ""}" x="4" y="${lo}">${name}</text>`, off ? `<text class="gm-none" x="${tx(T0) + 4}" y="${lo}">no consensus gate</text>` : `<path class="gm-trace${sig === "V" ? " gm-out" : ""}" d="${d}"/>`);
  });
  return p.join("");
}

export function readout(s: State, run: Run): string {
  const bad = glitches(run);
  const fall = bad.filter(([a]) => a < RISE);
  const rise = bad.filter(([a]) => a >= RISE);
  const fmt = (g: [number, number][], base: number) =>
    g.length ? g.map(([a, b]) => `<strong>V = 0 from ${a - base} to ${b - base} ns</strong>`).join(" and ") : "no glitch";
  const sf = settle(run, 0, RISE);
  const sr = settle(run, RISE, END + 1);
  return `<p><span class="gm-k">SEL falls:</span> ${fmt(fall, 0)}; settled after ${sf ?? 0} ns.</p><p><span class="gm-k">SEL rises:</span> ${fmt(rise, RISE)}; settled after ${sr === null ? 0 : sr - RISE} ns.</p>`;
}

export function render(props: Props = {}): string {
  const s = initial(props);
  const run = simulate(s.delays, s.consensus);
  return `<figure class="gm" data-delays="${enc(s)}" data-consensus="${s.consensus}" aria-label="A gate-level 2:1 multiplexer with adjustable gate delays and its simulated waveforms">
<svg class="gm-svg" data-part="schematic" viewBox="0 0 440 196" role="group" aria-label="Multiplexer schematic with a delay on each gate">${schematic(s, false)}</svg>
<div class="gm-readout" data-part="readout" aria-live="polite">${readout(s, run)}</div>
<svg class="gm-waves" data-part="waves" viewBox="0 0 440 ${wavesHeight(s)}" role="img" aria-label="Simulated waveforms with I = J = 1, SEL falling at 0 ns and rising at ${RISE} ns">${waves(s, run)}</svg>
<figcaption>A simulation with I = J = 1. SEL falls at 0 ns and rises at ${RISE} ns; red bands mark V at 0. Click a gate's delay to change it (1, 2 or 3 ns; focus it and use the arrow keys), or add the consensus term I·J to the OR. Delays are inertial, as for a Verilog <code>assign #d</code>: a pulse shorter than a gate's delay does not pass through it.</figcaption>
</figure>`;
}
