// What comes out of box B's terminals at each voltage forced on them, while the
// source inside is turned down from 12 V to nothing. A still drawing.

import { drawing, si, solve, text } from "#lib/schematic.ts";

export const SUPPLIES = [12, 8, 4, 0];
/** Amps out of the divider's terminals when they are held at v volts from outside. */
export const out = (supply: number, v: number): number =>
  solve([
    { id: "source", kind: "V", a: "in", b: "0", value: supply },
    { id: "r1", kind: "R", a: "in", b: "out", value: 4000 },
    { id: "r2", kind: "R", a: "out", b: "0", value: 12000 },
    { id: "held", kind: "V", a: "out", b: "0", value: v },
  ]).through("held");

const [L, R, T, B] = [40, 300, 28, 250];
const x = (v: number): number => L + (v / 9) * (R - L);
const y = (i: number): number => T + ((0.003 - i) / 0.006) * (B - T);

export function render(): string {
  const grid = [3, 2, 1, 0, -1, -2, -3]
    .map((ma) => `<path d="M${L} ${y(ma / 1000)}H${R}" style="stroke:var(${ma ? "--rule" : "--ink-3"})" stroke-width="1"/>${text([L - 8, y(ma / 1000)], String(ma).replace("-", "−"), { size: 12, role: "dim", anchor: "end" })}`)
    .join("");
  const ticks = [3, 6, 9].map((v) => text([x(v), B + 14], String(v), { size: 12, role: "dim" })).join("");
  const lines = SUPPLIES.map((s) => {
    const d = `M${x(0)} ${y(out(s, 0)).toFixed(1)}L${x(9)} ${y(out(s, 9)).toFixed(1)}`;
    return `<path d="${d}" style="stroke:var(${s ? "--ink-3" : "--ink"})" stroke-width="${s ? 1.5 : 2.6}"/>${text([R + 8, y(out(s, 9))], s ? `${s} V` : "off", { anchor: "start", bold: !s, role: s ? "dim" : "ink" })}`;
  }).join("");
  return drawing(
    [360, 282],
    `Current out of the divider's terminals against the voltage held on them, for four settings of the source inside. The lines are parallel. They start at ${SUPPLIES.map((s) => si(out(s, 0), "A")).join(", ")}, and the one with the source off passes through zero.`,
    grid,
    `<path d="M${L} ${T}V${B}" style="stroke:var(--ink-3)" stroke-width="1"/>`,
    ticks,
    text([L - 28, T - 18], "current out, mA", { size: 12, role: "amps", anchor: "start" }),
    text([R + 8, T - 18], "supply", { size: 12, role: "dim", anchor: "start" }),
    text([x(4.5), B + 28], "voltage held on the terminals, V", { size: 12, role: "volts" }),
    lines,
  );
}
