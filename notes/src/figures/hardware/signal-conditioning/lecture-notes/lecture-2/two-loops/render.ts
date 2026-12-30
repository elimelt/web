// The lecture's analogy as one still drawing: a pump and a narrow pipe beside
// a battery and a bulb, each thing in the same place in both loops.

import { battery, current, drawing, text, wire, type Point } from "#lib/schematic.ts";

const [T, B] = [40, 190];
const MID = (T + B) / 2;

/** Water: a pipe with walls, a pump at the left and a narrow stretch at the right. */
function water(l: number, r: number): string {
  const w = 7;
  // The pipe's two walls; the narrow stretch pinches them together.
  const pinch = (x: number, s: number): string => `V${MID - 38}Q${x} ${MID - 26} ${x - s * 4.6} ${MID - 20}V${MID + 20}Q${x} ${MID + 26} ${x} ${MID + 38}`;
  const outer = `M${l - w} ${T - w}H${r + w}${pinch(r + w, 1)}V${B + w}H${l - w}Z`;
  const inner = `M${l + w} ${T + w}H${r - w}${pinch(r - w, -1)}V${B - w}H${l + w}Z`;
  const drop = ([x, y]: Point, turn: number): string => `<path transform="translate(${x} ${y}) rotate(${turn})" d="M-9 0H5M1 -4L5 0L1 4" stroke-width="1.5"/>`;
  return (
    `<path class="tl-water" d="${outer}${inner}" fill-rule="evenodd"/>` +
    `<circle class="tl-pump" cx="${l}" cy="${MID}" r="21"/><path d="M${l} ${MID - 13}L${l + 11} ${MID + 7}H${l - 11}Z" fill="currentColor" stroke="none"/>` +
    [drop([(l + r) / 2, T], 0), drop([(l + r) / 2, B], 180), drop([r, T + 26], 90), drop([r, B - 24], 90)].join("")
  );
}

/** The bulb of a schematic: a circle with a cross. */
const bulb = ([x, y]: Point): string =>
  `<circle class="tl-bulb" cx="${x}" cy="${y}" r="17"/><path d="M${x - 12} ${y - 12}L${x + 12} ${y + 12}M${x + 12} ${y - 12}L${x - 12} ${y + 12}"/>`;
const electron = ([x, y]: Point): string => `<circle class="tl-electron" cx="${x}" cy="${y}" r="5.5"/><path d="M${x - 2.6} ${y}h5.2" stroke-width="1.4"/>`;

function circuit(l: number, r: number): string {
  const back: Point[] = [[l + 22, B], [(l + r) / 2, B], [r - 22, B]];
  return (
    battery([l, T + 30], [l, B - 30], { cells: 1 }) +
    wire([l, T + 30], [l, T], [r, T], [r, MID - 17]) +
    wire([r, MID + 17], [r, B], [l, B], [l, B - 30]) +
    bulb([r, MID]) +
    current([l + 30, T], [r - 30, T], "current") +
    back.map(electron).join("") +
    `<path d="M${l + 40} ${B + 13}H${r - 34}M${r - 38} ${B + 9}L${r - 34} ${B + 13}L${r - 38} ${B + 17}" stroke-width="1.2" style="stroke:var(--ink-3)"/>` +
    text([(l + r) / 2, B + 27], "electrons", { role: "dim", size: 12.5 })
  );
}

export function render(): string {
  const [l1, r1, l2, r2] = [26, 154, 218, 338];
  return drawing(
    [360, 224],
    "Two loops side by side. Left: a pump raises the pressure of water, which flows round a pipe and through a narrow stretch. Right: a battery raises the voltage of charge, which flows round a wire and through a bulb. The current arrow leaves the battery's plus end; the electrons move the other way.",
    water(l1, r1),
    text([(l1 + r1) / 2, T + 19], "high pressure", { size: 12, role: "volts" }),
    text([(l1 + r1) / 2, B - 19], "low pressure", { size: 12, role: "volts" }),
    text([l1 + 27, MID], "pump", { anchor: "start", size: 12.5 }),
    text([r1 - 12, MID], "narrow", { anchor: "end", size: 12.5 }),
    circuit(l2, r2),
    text([l2 + 18, MID], "1.5 V", { anchor: "start", role: "volts" }),
    text([r2 - 23, MID], "bulb", { anchor: "end", size: 12.5 }),
  );
}
