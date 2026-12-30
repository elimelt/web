// One sine wave on an offset, with the names of its measures on it.

import { drawing, text } from "#lib/schematic.ts";

export const WAVE = { offset: 1, amplitude: 2 };
export const rms = (offset: number, amplitude: number): number => Math.sqrt(offset * offset + (amplitude * amplitude) / 2);

const [L, R, T, B] = [78, 292, 22, 178];
const y = (v: number): number => B - ((v + 1.4) / 4.8) * (B - T);
const x = (cycles: number): number => L + (cycles / 1.5) * (R - L);
const { offset: O, amplitude: A } = WAVE;

const arrow = (x1: number, y1: number, x2: number, y2: number): string => {
  const [dx, dy] = [Math.sign(x2 - x1), Math.sign(y2 - y1)];
  const tip = (px: number, py: number, s: number): string => `<path d="M${px} ${py}l${dx ? -s * dx * 6 : -3} ${dy ? -s * dy * 6 : -3}l${dx ? 0 : 6} ${dy ? 0 : 6}Z" fill="currentColor" stroke="none"/>`;
  return `<g style="color:var(--ink-2)"><path d="M${x1} ${y1}L${x2} ${y2}" stroke-width="1.2"/>${tip(x2, y2, 1)}${tip(x1, y1, -1)}</g>`;
};
const guide = (v: number, to: number, from = L): string => `<path d="M${from} ${y(v)}H${to}" style="stroke:var(--ink-3)" stroke-width="1" stroke-dasharray="3 3"/>`;

export function render(): string {
  let d = "";
  for (let c = 0; c <= 1.5001; c += 0.01) d += `${d ? "L" : "M"}${x(c).toFixed(1)} ${y(O + A * Math.sin(2 * Math.PI * c)).toFixed(1)}`;
  const value = rms(O, A);
  return drawing(
    [360, 214],
    "A sine wave between −1 and 3 volts: 4 volts peak to peak, amplitude 2 volts, offset 1 volt, RMS 1.73 volts.",
    `<path d="M${L} ${y(0)}H${R}" style="stroke:var(--ink-3)" stroke-width="1"/>`,
    text([L - 8, y(0)], "0 V", { anchor: "end", size: 12.5, role: "dim" }),
    guide(O + A, 314, x(0.25)),
    guide(O - A, 314, x(0.75)),
    guide(O, R),
    text([L - 8, y(O)], "V_{dc} 1 V", { anchor: "end", size: 12.5 }),
    `<path d="M${L} ${y(value).toFixed(1)}H${R}" style="stroke:var(--c-green)" stroke-width="1.8"/>`,
    text([L - 8, y(value)], "RMS 1.73 V", { anchor: "end", size: 12.5 }),
    `<path d="${d}" style="stroke:var(--c-blue)" stroke-width="2.4"/>`,
    arrow(306, y(O + A), 306, y(O - A)),
    text([312, y(O)], "V_{pp} 4 V", { anchor: "start", size: 12.5 }),
    arrow(x(0.25), y(O), x(0.25), y(O + A)),
    text([x(0.25) + 6, y(1.32)], "2 V", { anchor: "start", size: 12.5 }),
    arrow(x(0.25), y(-1.75), x(1.25), y(-1.75)),
    text([x(0.75), y(-2.15)], "one period, 1/f", { size: 12.5 }),
  );
}
