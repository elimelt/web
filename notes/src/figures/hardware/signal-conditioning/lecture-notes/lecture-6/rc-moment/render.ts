// The loop with the peak voltage of each part, and the three voltages over one
// and a half cycles, read at one moment.

import { acSource, capacitor, drawing, resistor, text, wire } from "#lib/schematic.ts";
import { C, INK, R, arrows, moment, peak, signed, tint, word, type Name } from "../rc.ts";

export const HERTZ = 1000;
export const LAST = 540;
/** Degrees after the source's peak. */
export const START = 360;
const NAMES: readonly Name[] = ["source", "r", "c"];
const Z = arrows(HERTZ);

export function loop(): string {
  const [l, r, t, b] = [50, 210, 48, 188];
  const p = (n: Name): string => `${peak(Z[n]).toFixed(2)} V`;
  return drawing(
    [300, 214],
    `A loop of an AC source, a ${R / 1000} kilohm resistor and a ${Math.round(C * 1e9)} nanofarad capacitor. Peak voltages: source ${p("source")}, resistor ${p("r")}, capacitor ${p("c")}.`,
    acSource([l, t], [l, b]),
    wire([l, b], [r, b]),
    tint("r", resistor([l, t], [r, t])),
    tint("c", capacitor([r, t], [r, b])),
    text([l + 25, 109], "1 kHz", { anchor: "start", size: 12.5, role: "dim" }),
    word("source", [l + 25, 127], p("source"), { anchor: "start", size: 16, bold: true }),
    text([(l + r) / 2, t - 21], "2.2 kΩ", { size: 12.5, role: "dim" }),
    word("r", [(l + r) / 2, t + 23], p("r"), { size: 16, bold: true }),
    text([r + 19, 109], "100 nF", { anchor: "start", size: 12.5, role: "dim" }),
    word("c", [r + 19, 127], p("c"), { anchor: "start", size: 16, bold: true }),
  );
}

export const PLOT = { left: 34, right: 420, width: 430 };
const [T, B] = [22, 190];
const x = (turn: number): number => PLOT.left + (turn / LAST) * (PLOT.right - PLOT.left);
const y = (v: number): number => (T + B) / 2 - v * ((B - T) / 2);

export function waves(turn: number): string {
  const curve = (n: Name): string => {
    const d = Array.from({ length: LAST / 5 + 1 }, (_, i) => `${i ? "L" : "M"}${x(i * 5).toFixed(1)} ${y(moment(Z[n], i * 5)).toFixed(1)}`).join("");
    return `<path d="${d}" style="stroke:${INK[n]}" stroke-width="2.1"/>`;
  };
  const grid = [1, 0, -1].map((v) => `<path d="M${PLOT.left} ${y(v)}H${PLOT.right}" style="stroke:var(--rule)" stroke-width="1"/>${text([PLOT.left - 8, y(v)], v === 1 ? "1 V" : signed(v).replace(".00", ""), { size: 12, role: "dim", anchor: "end" })}`).join("");
  const ticks = [0, 0.5, 1, 1.5].map((ms) => text([x(ms * 360), B + 16], ms === 1.5 ? "1.5 ms" : String(ms), { size: 12, role: "dim" })).join("");
  const at = x(turn).toFixed(1);
  const dots = NAMES.map((n) => `<circle cx="${at}" cy="${y(moment(Z[n], turn)).toFixed(1)}" r="4.2" style="fill:${INK[n]};stroke:var(--paper)" stroke-width="1.4"/>`).join("");
  return drawing(
    [PLOT.width, 214],
    `The three voltages over one and a half cycles. The resistor's peaks before the source's and the capacitor's after it. ${spoken(turn)}`,
    grid,
    ticks,
    ...NAMES.map(curve),
    `<path class="rm-now" d="M${at} ${T - 12}V${B + 6}" style="stroke:var(--accent)" stroke-width="1.4"/><circle class="rm-grip" cx="${at}" cy="${T - 14}" r="5.5" style="fill:var(--accent)" stroke="none"/>`,
    dots,
  );
}

const ms = (turn: number): string => (turn / 360 / (HERTZ / 1000)).toFixed(2);
/** The three voltages as printed, each rounded on its own. */
export function shown(turn: number): Record<Name, number> {
  const round = (n: Name): number => Math.round(moment(Z[n], turn) * 100) / 100;
  return { source: round("source"), r: round("r"), c: round("c") };
}
/** Two correct roundings can add up to 0.01 more than a third. The cursor stops only where the printed sum holds. */
export const MOMENTS: readonly number[] = Array.from({ length: LAST / 2 + 1 }, (_, i) => i * 2).filter((turn) => {
  const v = shown(turn);
  return Math.abs(v.r + v.c - v.source) < 0.001;
});
export const nearest = (turn: number): number => MOMENTS.reduce((a, b) => (Math.abs(b - turn) < Math.abs(a - turn) ? b : a));
export function sum(turn: number): string {
  const v = shown(turn);
  const cell = (n: Name, s: string): string => `<td><b style="color:${INK[n]}">${s}</b></td>`;
  const line = (head: string, r: string, c: string, equals: string, s: string): string => `<tr><th scope="row">${head}</th>${cell("r", r)}<td>+</td>${cell("c", c)}<td>${equals}</td>${cell("source", s)}</tr>`;
  return `<table><thead><tr><th></th><th scope="col">resistor</th><td></td><th scope="col">capacitor</th><td></td><th scope="col">source</th></tr></thead><tbody>${line(`at ${ms(turn)} ms`, signed(v.r), signed(v.c), "=", signed(v.source))}${line("peaks", peak(Z.r).toFixed(2), peak(Z.c).toFixed(2), "≠", "1.00")}</tbody></table>`;
}
export function spoken(turn: number): string {
  const v = shown(turn);
  return `At ${ms(turn)} milliseconds: resistor ${signed(v.r)}, capacitor ${signed(v.c)}, source ${signed(v.source)} volts.`;
}

export const render = (turn = START): string => `<div class="rm-loop">${loop()}</div>
<div class="rm-waves"><div data-part="waves">${waves(turn)}</div><input data-part="moment" type="range" min="0" max="${LAST}" step="2" value="${turn}" aria-label="Moment" aria-valuetext="${spoken(turn)}" disabled></div>
<div class="rm-sum" data-part="sum">${sum(turn)}</div>`;
