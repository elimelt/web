// Power against time for a sensor and a radio, areas filled, and beside it the
// cell that a year of this takes, split the same way. Linear axes, true areas.
import { drawing, text } from "#lib/schematic.ts";
import { cell, TALL, WIDE } from "../cell.ts";
import { average, joules, type Load, need, PERIOD, RADIO, SENSOR } from "../model.ts";

const FLOOR = TALL + 6;
export const PLOT = { x: 26, wide: 250, tall: 128 };
const TOP = 16e-3;
const px = (s: number): number => (s / PERIOD) * PLOT.wide;
const py = (w: number): number => (w / TOP) * PLOT.tall;
const GREEN = "var(--c-green)";
const PURPLE = "var(--c-purple)";
/** The last fill is that of the letters; a rim of paper comes before it. */
const word = (s: string, c: string): string => s.replace(/fill:[^"]*"(?![^]*fill:)/, `fill:color-mix(in srgb, ${c} 82%, var(--ink))"`);
const area = (l: Load, at: number, on: number, c: string): string => `<rect data-area x="${(PLOT.x + px(at)).toFixed(2)}" y="${(FLOOR - py(on + l.watts)).toFixed(2)}" width="${px(l.seconds).toFixed(2)}" height="${py(l.watts).toFixed(2)}" stroke="none" style="fill:${c}"/>`;

export function render(): string {
  const start = 72;
  const { x, wide } = PLOT;
  const share = (l: Load) => need(average(l)).cells;
  const grams = (l: Load) => need(average(l)).grams;
  const mj = (l: Load) => `${Math.round(joules(l) * 1e3)} mJ`;
  const grid = [5, 10, 15].map((mw) => `<path d="M${x} ${(FLOOR - py(mw / 1e3)).toFixed(1)}h${wide}" stroke-width="1" style="stroke:var(--rule)"/>${text([x - 6, FLOOR - py(mw / 1e3)], String(mw), { size: 12, role: "dim", anchor: "end" })}`).join("");
  const cx = 360 - WIDE - 4;
  const total = grams(SENSOR) + grams(RADIO);
  return drawing(
    [360, FLOOR + 44],
    `Power over 100 seconds. A sensor draws half a milliwatt throughout, a low strip of 50 millijoules. A radio draws 15 milliwatts for one second, a tall sliver of 15 millijoules. A year of this takes ${total.toFixed(0)} grams of cell, under half of one cell: ${grams(SENSOR).toFixed(0)} for the sensor and ${grams(RADIO).toFixed(1)} for the radio.`,
    grid,
    area(SENSOR, 0, 0, GREEN),
    area(RADIO, start, SENSOR.watts, PURPLE),
    `<path d="M${x} ${FLOOR}h${wide}" stroke-width="1" style="stroke:var(--ink-3)"/>`,
    word(text([x + px(start) - 7, FLOOR - 92], "radio, 15 mW for 1 s", { anchor: "end", size: 12.5, halo: true }), PURPLE),
    word(text([x + px(start) - 7, FLOOR - 76], mj(RADIO), { anchor: "end", size: 12.5, bold: true, halo: true }), PURPLE),
    word(text([x + 4, FLOOR - 31], "sensor, 0.5 mW throughout", { anchor: "start", size: 12.5, halo: true }), GREEN),
    word(text([x + 4, FLOOR - 15], mj(SENSOR), { anchor: "start", size: 12.5, bold: true, halo: true }), GREEN),
    text([x - 22, 0], "mW", { size: 12, role: "dim", anchor: "start" }),
    text([x, FLOOR + 14], "0", { size: 12, role: "dim", anchor: "start" }),
    text([x + wide, FLOOR + 14], "100 s", { size: 12, role: "dim", anchor: "end" }),
    cell(cx, FLOOR, [
      { share: share(SENSOR), color: `color-mix(in srgb, ${GREEN} 38%, var(--paper))` },
      { share: share(RADIO), color: `color-mix(in srgb, ${PURPLE} 38%, var(--paper))` },
    ], "sc1-duty"),
    text([cx + WIDE / 2, FLOOR - (share(SENSOR) * TALL) / 2], `${grams(SENSOR).toFixed(0)} g`, { size: 12 }),
    text([cx + WIDE / 2, FLOOR - (share(SENSOR) + share(RADIO) / 2) * TALL], `${grams(RADIO).toFixed(0)} g`, { size: 11.5 }),
    text([cx + WIDE / 2, FLOOR + 14], "a year", { size: 12.5 }),
    text([cx + WIDE / 2, FLOOR + 30], `${total.toFixed(0)} g`, { size: 12.5, role: "dim" }),
  );
}
