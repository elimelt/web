// The mux's Karnaugh map at three moments of SEL's fall. A loop is filled
// while the AND gate it stands for puts out 1, as circuit.ts computes it.

import { PAGE, type Sig, simulate } from "../circuit.ts";

export const TIMES = [9.5, 11.5, 12.5];
const COLS = ["00", "01", "11", "10"];
const CW = 33, CH = 30, LEFT = 46, STEP = 146, TOP = 40;

/** Column, row, width and height of a loop, in cells. */
const LOOPS: [Sig, number, number, number, number][] = [
  ["w0", 2, 1, 2, 1],
  ["w1", 1, 0, 2, 1],
  ["x", 2, 0, 1, 2],
];

export function moment(extra: boolean, t: number) {
  const run = simulate(PAGE, { extra });
  const on = LOOPS.filter(([s]) => extra || s !== "x").map(([s]) => run.at(s, t));
  return { sel: run.at("SEL", t), on };
}

function map(extra: boolean, t: number, left: number): string {
  const { sel, on } = moment(extra, t);
  const top = TOP;
  const cells = [0, 1].flatMap((s) => COLS.map((_, i) => {
    return `<rect class="ls-cell" x="${left + i * CW}" y="${top + s * CH}" width="${CW}" height="${CH}"/>`;
  }));
  const bits = [0, 1].flatMap((s) => COLS.map((c, i) => {
    const one = c[s ? 0 : 1];
    const here = i === 2 && s === sel;
    const x = left + (i + 0.5) * CW, y = top + (s + 0.5) * CH;
    return `${here ? `<circle class="ls-here" cx="${x}" cy="${y}" r="9.5"/>` : ""}<text class="ls-bit${here ? " ls-in" : one === "1" ? "" : " ls-zero"}" x="${x}" y="${y + 4.5}">${one}</text>`;
  }));
  const loops = on.map((v, i) => {
    const [s, c, r, w, h] = LOOPS[i];
    const pad = s === "x" ? 4.5 : 2.5;
    return `<rect class="ls-loop ls-${s}${v ? " ls-on" : ""}" x="${left + c * CW + pad}" y="${top + r * CH + pad}" width="${w * CW - 2 * pad}" height="${h * CH - 2 * pad}" rx="8"/>`;
  });
  const sum = `<text class="ls-sum${on.includes(1) ? "" : " ls-none"}" x="${left + 2 * CW}" y="${top + 2 * CH + 20}">${on.join(" | ")} = ${on.includes(1) ? 1 : 0}</text>`;
  return cells.join("") + loops.join("") + bits.join("") + sum;
}

const says = (extra: boolean): string => TIMES.map((t) => {
  const { on } = moment(extra, t);
  const names = ["I and SEL", "J and not SEL", "I and J"].filter((_, i) => on[i] === 1);
  return `at ${t} ns ${names.length ? `filled: ${names.join("; ")}` : "no loop is filled and the OR is 0"}`;
}).join(", ");

export function render(extra = false): string {
  const side = [0, 1].map((s) => `<text class="ls-side" x="${LEFT - 6}" y="${TOP + s * CH + 19}">${s}</text>`).join("");
  const heads = TIMES.map((t, i) => `<text class="ls-time" x="${LEFT + i * STEP + 2 * CW}" y="12">${t} ns</text>${COLS.map((c, k) => `<text class="wf-ns" x="${LEFT + i * STEP + (k + 0.5) * CW}" y="33">${c}</text>`).join("")}`);
  return `<svg viewBox="0 0 480 ${TOP + 2 * CH + 28}" role="img" aria-label="Karnaugh map with ${extra ? "three" : "two"} loops: ${says(extra)}."><text class="wf-name" x="0" y="33">I J</text>${heads.join("")}<text class="wf-name" x="0" y="${TOP + CH + 4}">SEL</text>${side}<text class="wf-name" x="0" y="${TOP + 2 * CH + 20}">OR</text>${TIMES.map((t, i) => map(extra, t, LEFT + i * STEP)).join("")}</svg>`;
}
