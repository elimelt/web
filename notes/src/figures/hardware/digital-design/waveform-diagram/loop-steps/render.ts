// The mux's Karnaugh map at three moments of SEL's fall. A loop is filled
// while the AND gate it stands for puts out 1, as circuit.ts computes it.

import { PAGE, type Sig, simulate } from "../circuit.ts";

export const TIMES = [9.5, 11.5, 12.5];
const COLS = ["00", "01", "11", "10"];
const CW = 27, CH = 25, LEFT = 58, STEP = 146;
const ROW_TOP = [40, 146];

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

function map(extra: boolean, t: number, left: number, top: number): string {
  const { sel, on } = moment(extra, t);
  const cells = [0, 1].flatMap((s) => COLS.map((_, i) => {
    return `<rect class="ls-cell" x="${left + i * CW}" y="${top + s * CH}" width="${CW}" height="${CH}"/>`;
  }));
  const bits = [0, 1].flatMap((s) => COLS.map((c, i) => {
    const one = c[s ? 0 : 1];
    const here = i === 2 && s === sel;
    const x = left + (i + 0.5) * CW, y = top + (s + 0.5) * CH;
    return `${here ? `<circle class="ls-here" cx="${x}" cy="${y}" r="7.5"/>` : ""}<text class="ls-bit${here ? " ls-in" : one === "1" ? "" : " ls-zero"}" x="${x}" y="${y + 3.6}">${one}</text>`;
  }));
  const loops = on.map((v, i) => {
    const [s, c, r, w, h] = LOOPS[i];
    const pad = s === "x" ? 4.5 : 2.5;
    return `<rect class="ls-loop ls-${s}${v ? " ls-on" : ""}" x="${left + c * CW + pad}" y="${top + r * CH + pad}" width="${w * CW - 2 * pad}" height="${h * CH - 2 * pad}" rx="8"/>`;
  });
  const sum = `<text class="ls-sum${on.includes(1) ? "" : " ls-none"}" x="${left + 2 * CW}" y="${top + 2 * CH + 18}">${on.join(" | ")} = ${on.includes(1) ? 1 : 0}</text>`;
  return cells.join("") + loops.join("") + bits.join("") + sum;
}

export function render(): string {
  const rows = [false, true].map((extra, r) => {
    const top = ROW_TOP[r];
    const side = [0, 1].map((s) => `<text class="ls-side" x="${LEFT - 7}" y="${top + s * CH + 17}">${s}</text>`).join("");
    return `<text class="wf-name" x="0" y="${top + CH + 4}">SEL</text>${side}<text class="wf-name" x="0" y="${top + 2 * CH + 18}">OR</text>${TIMES.map((t, i) => map(extra, t, LEFT + i * STEP, top)).join("")}`;
  });
  const heads = TIMES.map((t, i) => `<text class="ls-time" x="${LEFT + i * STEP + 2 * CW}" y="11">${t} ns</text>${COLS.map((c, k) => `<text class="wf-ns" x="${LEFT + i * STEP + (k + 0.5) * CW}" y="33">${c}</text>`).join("")}`);
  return `<svg viewBox="0 0 480 218" role="img" aria-label="At 9.5 ns the loop of I and SEL is filled, at 11.5 ns neither is and their OR is 0, at 12.5 ns the loop of J and not SEL is filled. In a second row, with a third loop over I and J, that loop is filled every time."><text class="wf-name" x="0" y="33">I J</text>${heads.join("")}${rows.join("")}</svg>`;
}
