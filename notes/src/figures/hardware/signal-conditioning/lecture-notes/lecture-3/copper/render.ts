// One piece of wire, two of them end to end, two side by side: the two rules
// for resistors as length and area. A still drawing.

import { drawing, text } from "#lib/schematic.ts";

const R = 13;
/** A length of round wire lying on its side, with its cut end showing. */
const rod = (x: number, y: number, length: number, name: string): string =>
  `<path class="cu-side" d="M${x} ${y - R}H${x + length}A5 ${R} 0 0 1 ${x + length} ${y + R}H${x}A5 ${R} 0 0 1 ${x} ${y - R}Z"/><ellipse class="cu-end" cx="${x}" cy="${y}" rx="5" ry="${R}"/>${text([x + length / 2 + 4, y], name, { size: 13 })}`;

export function render(): string {
  const [x, w] = [16, 96];
  return drawing(
    [360, 158],
    "A piece of wire with resistance R. Two pieces end to end are twice as long and make 2R. Two side by side have twice the area and make R over 2.",
    rod(x, 24, w, "R"),
    text([x + w + 24, 24], "one length, one area", { anchor: "start", role: "dim", size: 13 }),
    rod(x + w, 72, w, "R"),
    rod(x, 72, w, "R"),
    text([x + 2 * w + 24, 72], "2R: twice as long", { anchor: "start", size: 13.5 }),
    rod(x, 118, w, "R"),
    rod(x, 118 + 2 * R, w, "R"),
    text([x + w + 24, 118 + R], "R/2: twice the area", { anchor: "start", size: 13.5 }),
  );
}
