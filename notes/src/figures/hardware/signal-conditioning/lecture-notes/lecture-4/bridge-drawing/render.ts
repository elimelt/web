// Lecture 3's bridge with the node names that bridge.py uses. A still drawing.

import { battery, dot, drawing, resistor, text, wire, type Point } from "#lib/schematic.ts";

/** The resistors as they are drawn: the same list as in bridge.py. */
export const PARTS: [string, string, number, Point, Point][] = [
  ["in", "p", 100, [120, 30], [120, 110]],
  ["p", "gnd", 300, [120, 110], [120, 190]],
  ["in", "q", 300, [260, 30], [260, 110]],
  ["q", "gnd", 100, [260, 110], [260, 190]],
  ["p", "q", 150, [120, 110], [260, 110]],
];

const name = (at: Point, s: string, anchor: "start" | "middle" | "end"): string =>
  `<g style="font-family:var(--mono)">${text(at, s, { anchor })}</g>`;

export const render = (): string =>
  drawing(
    [320, 215],
    "A bridge across 12 volts. From in, 100 ohms leads to p and 300 ohms to q. From p, 300 ohms leads to ground, and from q, 100 ohms. 150 ohms joins p and q.",
    battery([30, 85], [30, 135], { label: "12 V", side: "right" }),
    wire([30, 85], [30, 30], [260, 30]),
    wire([30, 135], [30, 190], [260, 190]),
    ...PARTS.map(([a, , ohms, from, to]) =>
      resistor(from, to, { label: `${ohms} Ω`, side: a === "p" && from[1] === to[1] ? "above" : from[0] === 120 ? "left" : "right" }),
    ),
    dot([120, 30]),
    dot([120, 190]),
    dot([120, 110]),
    dot([260, 110]),
    name([190, 16], "in", "middle"),
    name([106, 110], "p", "end"),
    name([274, 110], "q", "start"),
    name([190, 205], "gnd", "middle"),
  );
