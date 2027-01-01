// All 56 changes from one input to another, from circuit.ts: which make V
// pulse, and which ones a test bench makes that counts from 000 to 111.

import { type Inputs, simulate } from "../circuit.ts";

const N = [0, 1, 2, 3, 4, 5, 6, 7];
const CW = 44, CH = 25, LEFT = 120, TOP = 42;
const bits = (n: number) => n.toString(2).padStart(3, "0");
const set = (n: number): Inputs => ({ SEL: n >> 2 & 1, I: n >> 1 & 1, J: n & 1 }) as Inputs;

/** The value V pulses to, or null if it moves no more than it has to. */
export function pulse(a: number, b: number): 0 | 1 | null {
  const run = simulate([[0, set(a)], [10, set(b)]], { until: 25 });
  const after = run.of("V").filter((e) => e.t > 10);
  return after.length > Number(run.at("V", 9.5) !== run.at("V", 25)) ? (after[0].to as 0 | 1) : null;
}

export function render(): string {
  const mid = (i: number) => LEFT + (i + 0.5) * CW;
  const cells = N.flatMap((a) => N.map((b) => {
    const x = LEFT + b * CW, y = TOP + a * CH, cy = y + CH / 2;
    if (a === b) return "";
    const p = pulse(a, b);
    const mark = p === null ? `<circle class="cg-clean" cx="${mid(b)}" cy="${cy}" r="1.8"/>` : `<rect class="wf-wrong" x="${x + 2}" y="${y + 2}" width="${CW - 4}" height="${CH - 4}" rx="3"/><path class="cg-pulse" d="M${x + 8} ${p ? cy + 5 : cy - 5}h10v${p ? -10 : 10}h8v${p ? 10 : -10}h10"/>`;
    return `${mark}${b === a + 1 ? `<rect class="cg-count" x="${x + 2}" y="${y + 2}" width="${CW - 4}" height="${CH - 4}" rx="3"/>` : ""}`;
  }));
  const heads = N.map((n) => `<text class="cg-n" x="${mid(n)}" y="${TOP - 7}">${bits(n)}</text><text class="cg-n" x="${LEFT - 24}" y="${TOP + n * CH + 17}">${bits(n)}</text>`);
  const foot = TOP + 8 * CH + 10;
  return `<svg viewBox="0 0 480 ${foot + 22}" role="img" aria-label="Six of the 56 changes make V pulse: 000 to 101, 010 to 101, 110 to 001, 110 to 011, 111 to 001 and 111 to 011. None of them is a step of counting."><text x="0" y="${TOP + 17}">SEL I J,</text><text x="0" y="${TOP + 33}">before</text><text x="${LEFT}" y="13">SEL I J, after</text>${heads.join("")}${cells.join("")}
<rect class="cg-count" x="${LEFT + 2}" y="${foot}" width="30" height="17" rx="3"/><text x="${LEFT + 40}" y="${foot + 13}">made by counting</text><rect class="wf-wrong" x="${LEFT + 188}" y="${foot}" width="30" height="17" rx="3"/><path class="cg-pulse" d="M${LEFT + 193} ${foot + 4}h7v9h6v-9h7"/><text x="${LEFT + 226}" y="${foot + 13}">V pulses</text></svg>`;
}
