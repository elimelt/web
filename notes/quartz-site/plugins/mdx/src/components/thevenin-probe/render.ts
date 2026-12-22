// Markup for the Thevenin probe: the network with clickable nodes, the
// measurements for the chosen terminals, the terminal I-V line with the load's
// operating point, and the Thevenin and Norton equivalents. The build renders
// the preset's terminals; the client redraws the same parts.

import { esc } from "../../shared/format";
import { loaded, presets, presetNames, probe, thevenin, type Elem, type Net, type Probe, type Pt, type Seg } from "./model";

export interface State {
  preset: string;
  a: string | null;
  b: string | null;
  rl: number;
}

export function initialState(preset: string): State {
  const key = presets[preset] ? preset : "divider";
  const p = presets[key];
  return { preset: key, a: p.terminals[0], b: p.terminals[1], rl: p.rl };
}

// ---- Units.

function sig(x: number): string {
  let s = x.toPrecision(4);
  if (s.includes(".") && !s.includes("e")) s = s.replace(/\.?0+$/, "");
  return s.replace("-", "−");
}
export const volts = (v: number): string => (Math.abs(v) < 5e-10 ? "0 V" : `${sig(v)} V`);
export const amps = (i: number): string => {
  if (!Number.isFinite(i)) return "unbounded";
  if (Math.abs(i) < 5e-13) return "0 mA";
  return Math.abs(i) >= 1 ? `${sig(i)} A` : `${sig(i * 1000)} mA`;
};
export const ohms = (r: number): string => {
  if (!Number.isFinite(r)) return "∞";
  if (Math.abs(r) < 1e-9) return "0 Ω";
  return Math.abs(r) >= 1000 ? `${sig(r / 1000)} kΩ` : `${sig(r)} Ω`;
};
const valueText = (e: Elem): string => (e.kind === "R" ? ohms(e.value) : e.kind === "V" ? volts(e.value) : amps(e.value));

const f = (n: number): string => String(Math.round(n * 10) / 10);
const line = (cls: string, s: Seg): string => `<line class="${cls}" x1="${f(s[0].x)}" y1="${f(s[0].y)}" x2="${f(s[1].x)}" y2="${f(s[1].y)}"/>`;

/** A symbol centered on segment p→q: the zigzag, a voltage source or a current source. */
function symbol(kind: Elem["kind"], p: Pt, q: Pt, cls = "tp-sym"): { svg: string; mid: Pt; vertical: boolean } {
  const L = Math.hypot(q.x - p.x, q.y - p.y);
  const ux = (q.x - p.x) / L;
  const uy = (q.y - p.y) / L;
  const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  const vertical = Math.abs(uy) > Math.abs(ux);
  const half = kind === "R" ? 20 : 14;
  const s = { x: mid.x - ux * half, y: mid.y - uy * half };
  const e = { x: mid.x + ux * half, y: mid.y + uy * half };
  const leads = line("tp-wire", [p, s]) + line("tp-wire", [e, q]);
  if (kind === "R") {
    const pts = [s];
    for (let k = 0; k < 6; k++) {
      const t = ((k + 0.5) / 6) * 2 * half;
      const a = k % 2 ? -6 : 6;
      pts.push({ x: s.x + ux * t - uy * a, y: s.y + uy * t + ux * a });
    }
    pts.push(e);
    return { svg: `${leads}<path class="${cls}" d="M${pts.map((v) => `${f(v.x)} ${f(v.y)}`).join("L")}"/>`, mid, vertical };
  }
  const circle = `<circle class="${cls} tp-src" cx="${f(mid.x)}" cy="${f(mid.y)}" r="${half}"/>`;
  if (kind === "V") {
    const plus = { x: mid.x - ux * 6.5, y: mid.y - uy * 6.5 };
    const minus = { x: mid.x + ux * 6.5, y: mid.y + uy * 6.5 };
    return {
      svg: `${leads}${circle}<text class="tp-sign" x="${f(plus.x)}" y="${f(plus.y + 4)}" text-anchor="middle">+</text><text class="tp-sign" x="${f(minus.x)}" y="${f(minus.y + 4)}" text-anchor="middle">−</text>`,
      mid,
      vertical,
    };
  }
  // Current source: the arrow points from a to b, the direction of the source current.
  const tip = { x: mid.x + ux * 8, y: mid.y + uy * 8 };
  const tail = { x: mid.x - ux * 8, y: mid.y - uy * 8 };
  const head = `M${f(tip.x)} ${f(tip.y)}L${f(tip.x - ux * 5 - uy * 4)} ${f(tip.y - uy * 5 + ux * 4)}L${f(tip.x - ux * 5 + uy * 4)} ${f(tip.y - uy * 5 - ux * 4)}Z`;
  return { svg: `${leads}${circle}${line("tp-iarrow", [tail, tip])}<path class="tp-ihead" d="${head}"/>`, mid, vertical };
}

function label(name: string, value: string, mid: Pt, vertical: boolean, kind: Elem["kind"]): string {
  const off = kind === "R" ? 12 : 20;
  return vertical
    ? `<text class="tp-name" x="${f(mid.x + off)}" y="${f(mid.y - 3)}">${name}</text><text class="tp-val" x="${f(mid.x + off)}" y="${f(mid.y + 13)}">${value}</text>`
    : `<text class="tp-name" x="${f(mid.x)}" y="${f(mid.y - off + 1)}" text-anchor="middle">${name}</text><text class="tp-val" x="${f(mid.x)}" y="${f(mid.y + off + 10)}" text-anchor="middle">${value}</text>`;
}

const nodeNumber = (net: Net, id: string): number => net.nodes.findIndex((n) => n.id === id) + 1;

export function schematic(state: State): string {
  const pre = presets[state.preset];
  const net = pre.net;
  const out: string[] = [];
  for (const n of net.nodes) for (const w of n.wires) out.push(line("tp-wire", w));
  for (const e of net.elems) {
    for (const l of e.leads) out.push(line("tp-wire", l));
    const sym = symbol(e.kind, e.body[0], e.body[1]);
    out.push(sym.svg, label(e.id, valueText(e), sym.mid, sym.vertical, e.kind));
  }
  for (const n of net.nodes) {
    const role = n.id === state.a ? "A" : n.id === state.b ? "B" : "";
    const name = n.id === net.ground ? "ground" : `node ${nodeNumber(net, n.id)}`;
    out.push(
      `<g class="tp-node${role ? ` tp-${role}` : ""}" data-node="${n.id}" tabindex="0" role="button" aria-pressed="${role ? "true" : "false"}" aria-label="${esc(`${name}${role ? `, terminal ${role}` : ""}`)}">`,
      `<circle class="tp-hit" cx="${n.at.x}" cy="${n.at.y}" r="15"/>`,
      `<circle class="tp-dot" cx="${n.at.x}" cy="${n.at.y}" r="${role ? 7 : 5}"/>`,
      role ? `<text class="tp-tag" x="${n.at.x - 11}" y="${n.at.y - 9}" text-anchor="end">${role}</text>` : "",
      `</g>`,
    );
  }
  return `<svg class="tp-svg" viewBox="0 0 ${pre.width} ${pre.height}" style="max-width: ${Math.round(pre.width * 1.05)}px" role="group" aria-label="The network. Choose two nodes as terminals A and B.">${out.join("")}</svg>`;
}

export interface Reading {
  p: Probe;
  full: { v: number; i: number };
  eq: { v: number; i: number };
}

export function reading(state: State): Reading | null {
  if (!state.a || !state.b) return null;
  const net = presets[state.preset].net;
  const p = probe(net, state.a, state.b);
  return { p, full: loaded(net, state.a, state.b, state.rl), eq: thevenin(p, state.rl) };
}

const tname = (state: State, id: string | null): string => {
  const net = presets[state.preset].net;
  if (!id) return "?";
  return id === net.ground ? "ground" : `node ${nodeNumber(net, id)}`;
};

export function measurements(state: State, r: Reading | null = reading(state)): string {
  if (!state.a) return `<p class="tp-hint">Click a node for terminal A.</p>`;
  if (!r) return `<p class="tp-hint">Terminal A is ${tname(state, state.a)}. Click a second node for B.</p>`;
  const { p } = r;
  const ratio = Number.isFinite(p.isc) && Math.abs(p.isc) > 1e-15 ? ohms(p.voc / p.isc) : "undefined";
  return `<dl class="tp-dl">
<div><dt>Open circuit</dt><dd>V<sub>th</sub> = V<sub>oc</sub> = ${volts(p.voc)}</dd></div>
<div><dt>Short circuit</dt><dd>I<sub>no</sub> = I<sub>sc</sub> = ${amps(p.isc)}</dd></div>
<div><dt>Sources zeroed</dt><dd>R<sub>th</sub> = ${ohms(p.rth)}; V<sub>oc</sub>/I<sub>sc</sub> = ${ratio}</dd></div>
</dl>`;
}

export function agreement(state: State, r: Reading | null = reading(state)): string {
  if (!r) return "";
  const lead = `With R<sub>L</sub> = ${ohms(state.rl)} across A and B, the full network gives <strong>${volts(r.full.v)}, ${amps(r.full.i)}</strong>; the Thevenin equivalent gives <strong>${volts(r.eq.v)}, ${amps(r.eq.i)}</strong>.`;
  if (r.p.rth === 0) return `${lead} R<sub>th</sub> is zero: the terminals sit across an ideal voltage source, which has no Norton equivalent.`;
  return lead;
}

// ---- The terminal I-V line.

export const CW = 320;
export const CH = 220;
const CM = { l: 34, r: 14, t: 14, b: 40 };

export function chart(state: State, r: Reading | null = reading(state)): string {
  const frame = (inner: string) => `<svg class="tp-chart" viewBox="0 0 ${CW} ${CH}" role="img" aria-label="Terminal current-voltage line">${inner}</svg>`;
  if (!r) return frame(`<text class="tp-axis" x="${CW / 2}" y="${CH / 2}" text-anchor="middle">Choose terminal B</text>`);
  // Plot from the higher terminal, so the line sits in the first quadrant.
  const flip = r.p.voc < 0 || (r.p.voc === 0 && r.p.isc < 0) ? -1 : 1;
  const hi = flip > 0 ? "A" : "B";
  const voc = flip * r.p.voc;
  const isc = flip * r.p.isc;
  const op = { i: flip * r.full.i, v: flip * r.full.v };
  const iEnd = Number.isFinite(isc) ? isc : 2 * op.i;
  const x1 = Math.max(iEnd, op.i, 1e-12) * 1.12;
  const y1 = Math.max(voc, op.v, 1e-12) * 1.15;
  const X = (i: number) => CM.l + (i / x1) * (CW - CM.l - CM.r);
  const Y = (v: number) => CH - CM.b - (v / y1) * (CH - CM.t - CM.b);
  const parts: string[] = [
    `<line class="tp-ax" x1="${X(0)}" x2="${X(x1)}" y1="${Y(0)}" y2="${Y(0)}"/>`,
    `<line class="tp-ax" x1="${X(0)}" x2="${X(0)}" y1="${Y(0)}" y2="${Y(y1)}"/>`,
    `<text class="tp-axis" x="${CW - CM.r}" y="${CH - 8}" text-anchor="end">current out of ${hi}</text>`,
    `<text class="tp-axis" x="${X(0) - 6}" y="${Y(0) + 4}" text-anchor="end">0</text>`,
    `<text class="tp-axis" transform="translate(14 ${f(Y(y1 / 2))}) rotate(-90)" text-anchor="middle">V${hi === "A" ? "AB" : "BA"}</text>`.replace(/V(AB|BA)/, (_, t) => `V<tspan baseline-shift="sub" font-size="75%">${t}</tspan>`),
  ];
  // The load line V = I R_L, to the edge of the plot.
  let lx = x1;
  let ly = x1 * state.rl;
  if (ly > y1) {
    ly = y1;
    lx = y1 / state.rl;
  }
  parts.push(`<line class="tp-loadline" x1="${X(0)}" y1="${Y(0)}" x2="${f(X(lx))}" y2="${f(Y(ly))}"/>`);
  parts.push(`<line class="tp-ivline" x1="${X(0)}" y1="${f(Y(voc))}" x2="${f(X(iEnd))}" y2="${f(Y(Number.isFinite(isc) ? 0 : voc))}"/>`);
  parts.push(
    `<circle class="tp-end" cx="${X(0)}" cy="${f(Y(voc))}" r="4"/>`,
    `<text class="tp-axis" x="${X(0) + 8}" y="${f(Y(voc) - 7)}">open ${volts(voc)}</text>`,
  );
  if (Number.isFinite(isc)) {
    parts.push(
      `<circle class="tp-end" cx="${f(X(iEnd))}" cy="${Y(0)}" r="4"/>`,
      `<text class="tp-axis" x="${f(X(iEnd))}" y="${Y(0) + 15}" text-anchor="middle">short ${amps(iEnd)}</text>`,
    );
  } else parts.push(`<text class="tp-axis" x="${f(X(x1))}" y="${f(Y(voc) + 15)}" text-anchor="end">short: unbounded</text>`);
  parts.push(
    `<circle class="tp-op" cx="${f(X(op.i))}" cy="${f(Y(op.v))}" r="5.5"/>`,
    `<text class="tp-optext" x="${f(X(op.i) + 9)}" y="${f(Y(op.v) - 8)}">R<tspan baseline-shift="sub" font-size="75%">L</tspan></text>`,
  );
  return frame(parts.join(""));
}

// ---- The two equivalent circuits.

export function equivalents(state: State, r: Reading | null = reading(state)): string {
  const W = 320;
  const H = 220;
  if (!r) return `<svg class="tp-eq" viewBox="0 0 ${W} ${H}" role="img" aria-label="Equivalent circuits"></svg>`;
  const { p } = r;
  const out: string[] = [];
  // Thevenin: source on the left, R_th along the top, terminals and load on the right.
  const th = 18;
  out.push(`<text class="tp-eqtitle" x="8" y="${th - 4}">Thevenin</text>`);
  const vs = symbol("V", { x: 30, y: th + 10 }, { x: 30, y: th + 84 }, "tp-sym");
  out.push(vs.svg, `<text class="tp-val" x="50" y="${th + 51}">${volts(p.voc)}</text>`);
  if (p.rth > 0) {
    const rs = symbol("R", { x: 30, y: th + 10 }, { x: 240, y: th + 10 });
    out.push(rs.svg, `<text class="tp-val" x="135" y="${th - 2}" text-anchor="middle">${ohms(p.rth)}</text>`);
  } else out.push(line("tp-wire", [{ x: 30, y: th + 10 }, { x: 240, y: th + 10 }]), `<text class="tp-val" x="135" y="${th + 4}" text-anchor="middle">R<tspan baseline-shift="sub" font-size="75%">th</tspan> = 0</text>`);
  out.push(line("tp-wire", [{ x: 30, y: th + 84 }, { x: 240, y: th + 84 }]));
  const loadTh = symbol("R", { x: 240, y: th + 10 }, { x: 240, y: th + 84 }, "tp-load");
  out.push(loadTh.svg, `<text class="tp-val" x="256" y="${th + 51}">R<tspan baseline-shift="sub" font-size="75%">L</tspan> ${ohms(state.rl)}</text>`);
  out.push(`<text class="tp-tagsm" x="240" y="${th + 4}" text-anchor="middle">A</text><text class="tp-tagsm" x="240" y="${th + 100}" text-anchor="middle">B</text>`);
  // Norton.
  const nt = 130;
  out.push(`<text class="tp-eqtitle" x="8" y="${nt - 4}">Norton</text>`);
  if (Number.isFinite(p.isc) && p.rth > 0 && Number.isFinite(p.rth)) {
    const is = symbol("I", { x: 30, y: nt + 74 }, { x: 30, y: nt + 10 });
    const rn = symbol("R", { x: 150, y: nt + 10 }, { x: 150, y: nt + 74 });
    const rl = symbol("R", { x: 240, y: nt + 10 }, { x: 240, y: nt + 74 }, "tp-load");
    out.push(
      line("tp-wire", [{ x: 30, y: nt + 10 }, { x: 240, y: nt + 10 }]),
      line("tp-wire", [{ x: 30, y: nt + 74 }, { x: 240, y: nt + 74 }]),
      is.svg,
      rn.svg,
      rl.svg,
      `<text class="tp-val" x="50" y="${nt + 46}">${amps(p.isc)}</text>`,
      `<text class="tp-val" x="164" y="${nt + 46}">${ohms(p.rth)}</text>`,
      `<text class="tp-val" x="256" y="${nt + 46}">R<tspan baseline-shift="sub" font-size="75%">L</tspan></text>`,
    );
  } else {
    out.push(`<text class="tp-val" x="8" y="${nt + 22}">No Norton equivalent: the short-circuit</text><text class="tp-val" x="8" y="${nt + 38}">current through an ideal voltage source</text><text class="tp-val" x="8" y="${nt + 54}">is unbounded.</text>`);
  }
  return `<svg class="tp-eq" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`Thevenin equivalent ${volts(p.voc)} in series with ${ohms(p.rth)}; Norton equivalent ${amps(p.isc)} in parallel with ${ohms(p.rth)}`)}">${out.join("")}</svg>`;
}

export function render(props: { preset?: string } = {}): string {
  const state = initialState(props.preset ?? "divider");
  const r = reading(state);
  const options = presetNames.map((k) => `<option value="${k}"${k === state.preset ? " selected" : ""}>${esc(presets[k].label)}</option>`).join("");
  return `<figure class="thevenin-probe" data-preset="${state.preset}" aria-label="Thevenin and Norton equivalents between any two nodes">
<div class="tp-net" data-part="net">${schematic(state)}</div>
<div class="tp-meas" data-part="meas" aria-live="polite">${measurements(state, r)}</div>
<div class="tp-pair">
<div class="tp-col" data-part="chart">${chart(state, r)}</div>
<div class="tp-col"><div data-part="eq">${equivalents(state, r)}</div>
<label class="tp-rl"><span>Load R<sub>L</sub></span> <input type="number" name="rl" min="0.001" max="1000" step="any" value="${state.rl / 1000}" disabled> kΩ</label></div>
</div>
<p class="tp-agree" data-part="agree">${agreement(state, r)}</p>
<label class="tp-preset"><span>Network</span> <select name="preset" disabled>${options}</select></label>
<figcaption>Click a node for terminal A and another for B. The figure solves the network open-circuited, short-circuited and with its sources zeroed, and draws the straight line those measurements fix; the dot is the operating point with the load attached.</figcaption>
</figure>`;
}
