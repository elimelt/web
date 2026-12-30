// A still drawing: an SRAM cell and a DRAM cell on their bit lines, each over
// the voltage of the line while the cell is read.
import { capacitor, dot, drawing, ground, nmos, text, wire } from "#lib/schematic.ts";
import { AMP, END, OPEN, dram, sram } from "./model.ts";

const n = (v: number) => String(+v.toFixed(1));
const small = { size: 12, role: "dim" as const };
const inverter = (x: number, y: number, way: 1 | -1) =>
  `<path d="M${x - 9 * way} ${y - 9}V${y + 9}L${x + 7 * way} ${y}Z" style="fill:var(--paper)"/><circle cx="${x + 10 * way}" cy="${y}" r="3" style="fill:var(--paper)"/>`;

// ---- The voltage plots share one place under the circuits.
const L = 40;
const R = 296;
const TOP = 176;
const BASE = 252;
const X = (t: number) => L + (t / END) * (R - L);
const Y = (v: number) => BASE - v * (BASE - TOP);
const curve = (f: (t: number) => number, cls: string) =>
  `<path class="cd-curve ${cls}" d="M${Array.from({ length: END + 1 }, (_, t) => `${n(X(t))} ${n(Y(f(t)))}`).join("L")}"/>`;
const mark = (t: number) => `<path class="cd-mark" d="M${n(X(t))} ${TOP - 6}V${BASE}"/>`;
const frame = `<path class="cd-mark" d="M${L} ${TOP}H${R}M${L} ${BASE}H${R}"/>${text([L - 6, TOP], "full", { ...small, anchor: "end" })}${text([L - 6, BASE], "0", { ...small, anchor: "end" })}`;

const sramCell = drawing(
  [300, 274],
  "SRAM: two inverters in a ring, joined to two bit lines by two transistors. While the word line is open the ring pulls one line down to 0.",
  text([150, 9], "SRAM cell", { bold: true, size: 13.5 }),
  wire([20, 32], [280, 32]), text([150, 44], "word line", small),
  wire([30, 22], [30, 142]), wire([270, 22], [270, 142]),
  nmos([70, 72], { turn: 90 }), nmos([230, 72], { turn: -90, flip: true }),
  wire([70, 32], [70, 42]), wire([230, 32], [230, 42]), dot([70, 32]), dot([230, 32]),
  wire([40, 82], [30, 82]), wire([270, 82], [260, 82]), dot([30, 82]), dot([270, 82]),
  wire([100, 82], [116, 82]), wire([200, 82], [184, 82]),
  wire([184, 66], [184, 110], [116, 110], [116, 66], [184, 66]), dot([116, 82]), dot([184, 82]),
  inverter(149, 66, 1), inverter(151, 110, -1),
  text([42, 132], "bit line", { ...small, anchor: "start" }), text([258, 132], "bit line", { ...small, anchor: "end" }),
  frame, mark(OPEN),
  curve(() => 1, "cd-dim"), curve(sram, "cd-line"),
  text([X(OPEN), BASE + 13], "word line opens", { ...small, anchor: "start" }),
  text([X(53), Y(0.42)], "the cell keeps pulling", { size: 12, anchor: "start" }),
);

const dramCell = drawing(
  [300, 274],
  "DRAM: one transistor and one capacitor on a bit line. The line starts at half the supply, the cell nudges it slightly, and then an amplifier drives line and cell all the way.",
  text([150, 9], "DRAM cell", { bold: true, size: 13.5 }),
  wire([20, 32], [280, 32]), text([230, 44], "word line", small),
  wire([70, 22], [70, 116]),
  `<path d="M58 116H82L70 134Z" style="fill:var(--paper)"/>`, wire([70, 134], [70, 144]), text([88, 126], "sense amplifier", { ...small, anchor: "start" }),
  nmos([130, 72], { turn: 90 }), wire([130, 32], [130, 42]), dot([130, 32]),
  wire([100, 82], [70, 82]), dot([70, 82]),
  wire([160, 82], [200, 82]), capacitor([200, 82], [200, 112]), ground([200, 112]),
  text([216, 97], "holds the bit", { ...small, anchor: "start" }),
  text([58, 62], "bit line", { ...small, anchor: "end" }),
  frame, text([L - 6, Y(0.5)], "half", { ...small, anchor: "end" }), mark(OPEN), mark(AMP),
  curve((t) => dram(t).cell, "cd-cell"), curve((t) => dram(t).line, "cd-line"),
  text([X(OPEN), BASE + 13], "word line opens", { ...small, anchor: "start" }),
  text([X(AMP) + 5, Y(0.12)], "amplifier switches on", { size: 12, anchor: "start" }),
  text([X(66), Y(0.7)], "cell fills up", { size: 12, anchor: "start" }),
  text([X(1), Y(1) + 13], "cell", { size: 12, anchor: "start" }),
  text([X(1), Y(0.5) + 12], "bit line", { size: 12, anchor: "start" }),
);

export const render = (): string => `<div class="cd-pair">${sramCell}${dramCell}</div>
<p class="cd-key">Voltages on the bit lines during a read, sketched and not measured. The SRAM cell holds a 0 on its left side, the DRAM cell a 1.</p>`;
