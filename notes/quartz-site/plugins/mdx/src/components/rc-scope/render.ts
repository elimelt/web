// Markup for the RC scope: the oscilloscope screen with the input sketch and
// the computed output, the schematic whose component values are menus, and
// the phasor dial for the sketch's dominant frequency.

import { esc, num } from "../../shared/format";
import { analyse, C_VALUES, DT, N, R_VALUES, shapes, T, V_MAX, type Analysis } from "./model";

export interface State {
  u: number[];
  r: number;
  c: number;
  /** Keyboard pen: sample index and level. */
  pen: { i: number; v: number };
}

export const initialState = (): State => ({ u: shapes.sine.make(), r: 2200, c: 100e-9, pen: { i: 0, v: 0 } });

// ---- The screen: 10 by 8 divisions of 50 units; 0.5 ms and 0.5 V per division.

export const SW = 500;
export const SH = 400;
export const xOf = (i: number): number => (i / N) * SW;
export const yOf = (v: number): number => SH / 2 - (v / V_MAX) * (SH / 2);
export const iOf = (x: number): number => (x / SW) * N;
export const vOf = (y: number): number => ((SH / 2 - y) / (SH / 2)) * V_MAX;

const f = (n: number): string => String(Math.round(n * 10) / 10);
const trace = (v: number[]): string => {
  const pts = v.map((y, i) => `${f(xOf(i))},${f(yOf(y))}`);
  pts.push(`${SW},${f(yOf(v[0]))}`);
  return pts.join(" ");
};

export const ohmsText = (r: number): string => (r >= 1000 ? `${r / 1000} kΩ` : `${r} Ω`);
export const faradText = (c: number): string => (c >= 1e-6 ? `${+(c * 1e6).toPrecision(3)} µF` : `${+(c * 1e9).toPrecision(3)} nF`);

export function screen(state: State, a: Analysis = analyse(state.u, state.r * state.c)): string {
  const grid: string[] = [];
  for (let k = 1; k < 10; k++) grid.push(`<line class="rcs-grid${k === 5 ? " rcs-axis" : ""}" x1="${k * 50}" x2="${k * 50}" y1="0" y2="${SH}"/>`);
  for (let k = 1; k < 8; k++) grid.push(`<line class="rcs-grid${k === 4 ? " rcs-axis" : ""}" x1="0" x2="${SW}" y1="${k * 50}" y2="${k * 50}"/>`);
  const pen = state.pen;
  return `<svg class="rcs-screen" viewBox="0 0 ${SW} ${SH}" tabindex="0" role="application" aria-label="Oscilloscope screen. Draw the input with the pointer. With the keyboard, Up and Down set the pen level and Right draws to the right; Home returns to the start.">
<rect class="rcs-bg" x="0" y="0" width="${SW}" height="${SH}"/>${grid.join("")}
<polyline class="rcs-in" points="${trace(state.u)}"/>
<polyline class="rcs-out" points="${trace(a.out)}"/>
<circle class="rcs-pen" cx="${f(xOf(pen.i))}" cy="${f(yOf(pen.v))}" r="6"/>
<text class="rcs-lab" x="8" y="${SH - 10}">0.5 V/div · 0.5 ms/div</text>
<text class="rcs-lab rcs-lin" x="8" y="20">input (drawn)</text>
<text class="rcs-lab rcs-lout" x="8" y="48">output (computed)</text>
</svg>`;
}

export function dial(state: State, a: Analysis = analyse(state.u, state.r * state.c)): string {
  const cx = 90;
  const cy = 86;
  const R = 66;
  const parts = [
    `<circle class="rcs-ring" cx="${cx}" cy="${cy}" r="${R}"/>`,
    `<line class="rcs-ring" x1="${cx - R - 6}" x2="${cx + R + 6}" y1="${cy}" y2="${cy}"/>`,
    `<line class="rcs-ring" x1="${cx}" x2="${cx}" y1="${cy - R - 6}" y2="${cy + R + 6}"/>`,
  ];
  let text = "No AC component";
  if (a.k) {
    const { mag, phase } = a.formula;
    const tip = { x: cx + R * mag * Math.cos(phase), y: cy - R * mag * Math.sin(phase) };
    const arcR = 22;
    const arcEnd = { x: cx + arcR * Math.cos(phase), y: cy - arcR * Math.sin(phase) };
    parts.push(
      `<line class="rcs-pin" x1="${cx}" y1="${cy}" x2="${cx + R}" y2="${cy}"/>`,
      `<path class="rcs-arc" d="M${cx + arcR} ${cy}A${arcR} ${arcR} 0 0 1 ${f(arcEnd.x)} ${f(arcEnd.y)}"/>`,
      `<line class="rcs-pout" x1="${cx}" y1="${cy}" x2="${f(tip.x)}" y2="${f(tip.y)}"/>`,
      `<circle class="rcs-tip" cx="${f(tip.x)}" cy="${f(tip.y)}" r="4"/>`,
    );
    if (a.measured) {
      const m = a.measured;
      parts.push(`<circle class="rcs-meas" cx="${f(cx + R * m.mag * Math.cos(m.phase))}" cy="${f(cy - R * m.mag * Math.sin(m.phase))}" r="7"/>`);
    }
    text = `${num(mag, 3)} at ${num((phase * 180) / Math.PI, 1)}°`;
  }
  return `<svg class="rcs-dial" viewBox="0 0 180 186" role="img" aria-label="${esc(`Phasor dial: output relative to input, ${text}`)}">${parts.join("")}<text class="rcs-dtext" x="${cx}" y="182" text-anchor="middle">${text}</text></svg>`;
}

const fmtHz = (hz: number): string => (hz >= 1000 ? `${+(hz / 1000).toPrecision(3)} kHz` : `${+hz.toPrecision(3)} Hz`);
const fmtTime = (s: number): string => (s >= 1e-3 ? `${+(s * 1e3).toPrecision(3)} ms` : `${+(s * 1e6).toPrecision(3)} µs`);

export function readout(state: State, a: Analysis = analyse(state.u, state.r * state.c)): string {
  const tau = state.r * state.c;
  const head = `RC = ${fmtTime(tau)}, so f<sub>c</sub> = 1/(2πRC) = ${fmtHz(1 / (2 * Math.PI * tau))}.`;
  if (!a.k) return `${head} The sketch is constant, so the output settles to the same level.`;
  const deg = (p: number) => `${num((p * 180) / Math.PI, 1)}°`;
  const m = a.measured!;
  return `${head} The sketch's largest component is at ${fmtHz(a.f)}, where 1/(1 + jωRC) gives gain <strong>${num(a.formula.mag, 3)}</strong> and phase <strong>${deg(a.formula.phase)}</strong> (dot on the dial). Measured from the two traces at that frequency: ${num(m.mag, 3)} and ${deg(m.phase)} (ring).`;
}

export function schematic(state: State, disabled: boolean): string {
  const opt = (values: number[], chosen: number, text: (v: number) => string) =>
    values.map((v) => `<option value="${v}"${Math.abs(v - chosen) < v * 1e-9 ? " selected" : ""}>${text(v)}</option>`).join("");
  const zig: string[] = [];
  for (let k = 0; k < 6; k++) zig.push(`${66 + (k + 0.5) * 8},${50 + (k % 2 ? -6 : 6)}`);
  return `<div class="rcs-schem">
<svg class="rcs-schsvg" viewBox="0 0 240 130" aria-hidden="true">
<circle class="rcs-term" cx="10" cy="50" r="4"/><text class="rcs-slab" x="10" y="70" text-anchor="middle">in</text>
<polyline class="rcs-wire" points="14,50 66,50 ${zig.join(" ")} 114,50 226,50"/>
<circle class="rcs-node" cx="180" cy="50" r="3"/>
<line class="rcs-wire" x1="180" y1="50" x2="180" y2="80"/>
<line class="rcs-plate" x1="166" y1="80" x2="194" y2="80"/><line class="rcs-plate" x1="166" y1="88" x2="194" y2="88"/>
<line class="rcs-wire" x1="180" y1="88" x2="180" y2="110"/>
<line class="rcs-wire" x1="168" y1="110" x2="192" y2="110"/><line class="rcs-wire" x1="173" y1="115" x2="187" y2="115"/><line class="rcs-wire" x1="177" y1="120" x2="183" y2="120"/>
<circle class="rcs-term" cx="230" cy="50" r="4"/><text class="rcs-slab" x="230" y="70" text-anchor="middle">out</text>
</svg>
<label class="rcs-r">R <select name="r"${disabled ? " disabled" : ""}>${opt(R_VALUES, state.r, ohmsText)}</select></label>
<label class="rcs-c">C <select name="c"${disabled ? " disabled" : ""}>${opt(C_VALUES, state.c, faradText)}</select></label>
</div>`;
}

export function render(): string {
  const state = initialState();
  const a = analyse(state.u, state.r * state.c);
  const buttons = Object.entries(shapes)
    .map(([k, s]) => `<button type="button" name="shape" value="${k}" disabled>${esc(s.label)}</button>`)
    .join("");
  return `<figure class="rc-scope" aria-label="An RC low-pass filter on an oscilloscope; draw the input">
<div class="rcs-layout">
<div class="rcs-scr" data-part="screen">${screen(state, a)}</div>
<div class="rcs-side">
${schematic(state, true)}
<div class="rcs-dialbox" data-part="dial">${dial(state, a)}</div>
</div>
</div>
<div class="rcs-shapes"><span>Start from</span>${buttons}</div>
<p class="rcs-read" data-part="read" aria-live="polite">${readout(state, a)}</p>
<figcaption>A simulation: draw on the screen to set the input; the output is the periodic steady state of dV/dt = (V<sub>in</sub> − V)/RC, integrated exactly between the ${N} samples (${+(DT * 1e6).toPrecision(3)} µs apart) of the ${T * 1000} ms window, which repeats.</figcaption>
</figure>`;
}
