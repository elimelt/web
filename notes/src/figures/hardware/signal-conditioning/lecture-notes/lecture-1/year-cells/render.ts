// A one-centimetre device beside the cells it needs for a year at 10 mW.
import { drawing, text } from "#lib/schematic.ts";
import { cell, TALL, WIDE } from "../cell.ts";
import { MM, need } from "../model.ts";

export const WATTS = 10e-3;
const FLOOR = TALL + 6;
const FROM = 60;
const SIDE = 10 * MM;

export function render(): string {
  const { cells, grams, cm3 } = need(WATTS);
  const row = Array.from({ length: Math.ceil(cells) }, (_, i) => cell(FROM + i * WIDE, FLOOR, [{ share: Math.min(1, cells - i), color: "color-mix(in srgb, var(--c-green) 38%, var(--paper))" }], `sc1-year-${i}`)).join("");
  const x = 8;
  const y = FLOOR - SIDE;
  const cube = `<g data-cube stroke-width="1.3"><path d="M${x} ${y}h${SIDE}v${SIDE}h-${SIDE}z" style="fill:var(--ink-2);stroke:var(--ink-2)"/><path d="M${x} ${y}l6 -5h${SIDE}l-6 5zM${x + SIDE} ${y}l6 -5v${SIDE}l-6 5z" style="fill:var(--ink-3);stroke:var(--ink-2)"/></g>`;
  const mid = FROM + (Math.ceil(cells) * WIDE) / 2;
  return drawing(
    [360, FLOOR + 44],
    `Drawn to one scale: a device of one cubic centimetre, and the ${cells.toFixed(1)} lithium-ion cells that run it for a year at 10 milliwatts. They weigh ${Math.round(grams)} grams and fill ${Math.round(cm3)} cubic centimetres.`,
    cube,
    row,
    text([4, FLOOR + 14], "device", { anchor: "start", size: 12.5 }),
    text([4, FLOOR + 30], "1 cm³", { anchor: "start", size: 12.5, role: "dim" }),
    text([mid, FLOOR + 14], "its cells for a year at 10 mW", { size: 12.5 }),
    text([mid, FLOOR + 30], `${Math.round(cm3)} cm³, ${Math.round(grams)} g`, { size: 12.5, role: "dim" }),
  );
}
