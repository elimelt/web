// The longest path of an 8-bit counter: one flip-flop, a wire, and a tile's carry chain. A still drawing.

import { BITS, DELAY, pathOf } from "../model.ts";

const ns = (ps: number): string => (ps / 1000).toFixed(3);
const PITCH = 34;
const HIGH = 25;
const LEFT = 48;
const WIDE = 118;
/** Middle of a cell, counted from the top: bit 7 first, the feeding cell eighth, bit 0 after a gap. */
const y = (n: number): number => 20 + n * PITCH + (n === BITS ? 22 : 0);
const RAIL = LEFT + 14;
const FLOP = LEFT + WIDE - 24;

const cell = (n: number, name: string, flop: boolean): string =>
  `<rect class="fc-cell" x="${LEFT}" y="${y(n) - HIGH / 2}" width="${WIDE}" height="${HIGH}"/><text x="${LEFT + 28}" y="${y(n)}" dy="0.35em">${name}</text>${flop ? `<rect class="fc-flop" x="${FLOP}" y="${y(n) - 8}" width="15" height="16"/><path class="fc-clock" d="M${FLOP} ${y(n) + 1}l5 3l-5 3"/>` : ""}`;
const label = (at: number, value: string, what: string): string =>
  `<text class="fc-label" x="186" y="${at}" dy="0.35em"><tspan class="fc-ns">${value}</tspan> ${what}</text>`;

export function render(): string {
  const last = BITS - 1;
  const cells = [cell(0, `bit ${last}`, true)];
  for (let n = 1; n < last; n++) cells.push(cell(n, `bit ${last - n}`, true));
  cells.push(cell(last, "carry in", false), cell(BITS, "bit 0", true));
  const wire = `M${FLOP + 15} ${y(BITS)}H${LEFT + WIDE + 10}V${y(BITS) - 28}H${LEFT - 16}V${y(last)}H${RAIL}`;
  const carry = `M${RAIL} ${y(last)}V${y(0) + 6}`;
  const end = `M${RAIL} ${y(0) + 6}V${y(0)}H${LEFT + 24}M${LEFT + 72} ${y(0)}H${FLOP}`;
  const labels = [
    label(y(0) - 8, ns(DELAY.input), "carry to table"),
    label(y(0) + 8, ns(DELAY.setup), "table and setup"),
    `<path class="fc-brace" d="M174 ${y(1) - 10}h5V${y(last - 1) + 10}h-5"/>`,
    label((y(1) + y(last - 1)) / 2, `${BITS - 2} × ${ns(DELAY.step)}`, "carry"),
    label(y(last), ns(DELAY.enter), "into the chain"),
    label(y(BITS) - 28, ns(DELAY.wire), "wire"),
    label(y(BITS), ns(DELAY.clock), "clock to output"),
  ];
  const total = pathOf(BITS);
  return `<svg viewBox="0 0 340 ${y(BITS) + 18}" role="img" aria-label="From the flip-flop of bit 0 a wire leads to a cell that feeds the carry chain. The carry rises through bits 1 to 6 and ends in the table and flip-flop of bit 7.">${cells.join("")}<path class="fc-wire" d="${wire}"/><path class="fc-carry" d="${carry}"/><path class="fc-end" d="${end}"/>${labels.join("")}</svg>
<p>Times are in nanoseconds. The total is ${ns(total)} ns, or ${Math.round(1e6 / total)} MHz.</p>`;
}
