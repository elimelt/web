// The note's circuit three times: the 5 V source off, the 9 V source off, and
// both on with the resistor to ground taken out. Still drawings.

import { dot, drawing, ground, resistor, si, solve, source, terminal, text, wire, type Part, type Point } from "#lib/schematic.ts";

const net = (nine: number, five: number, load: number | null): Part[] => [
  { id: "s1", kind: "V", a: "a", b: "0", value: nine },
  { id: "s2", kind: "V", a: "b", b: "0", value: five },
  { id: "r1", kind: "R", a: "a", b: "n", value: 1000 },
  { id: "r2", kind: "R", a: "b", b: "n", value: 2000 },
  ...(load ? [{ id: "r3", kind: "R", a: "n", b: "0", value: load } as Part] : []),
];
export const volts = (nine: number, five: number, load: number | null = 2000): number => solve(net(nine, five, load)).at("n");
/** Both sources off, 1 A pushed in at the node: the volts are the ohms. */
export const seen = (): number => solve([...net(0, 0, null), { id: "test", kind: "I", a: "0", b: "n", value: 1 }]).at("n");

const [L, M, R, T, B] = [22, 95, 168, 52, 176];

function circuit(nine: boolean, five: boolean, load: boolean): string {
  const v = si(volts(nine ? 9 : 0, five ? 5 : 0, load ? 2000 : null), "V");
  const side = (x: number, on: boolean, name: string, inward: "left" | "right"): string => {
    const [a, b]: [Point, Point] = [[x, T], [x, B]];
    if (on) return source(a, b, { label: name, side: inward });
    return `<g style="color:var(--c-blue)" stroke-width="2.6">${wire(a, b)}</g>${text([x + (inward === "right" ? 9 : -9), (T + B) / 2], "0 V", { role: "volts", anchor: inward === "right" ? "start" : "end" })}`;
  };
  return drawing(
    [190, 206],
    `${nine ? "9 volts on" : "9 volt source replaced by a wire"}, ${five ? "5 volts on" : "5 volt source replaced by a wire"}, ${load ? "resistor to ground in place" : "resistor to ground taken out"}. The node is at ${v}.`,
    side(L, nine, "9 V", "right"),
    side(R, five, "5 V", "left"),
    resistor([L, T], [M, T], { label: "1 kΩ" }),
    resistor([R, T], [M, T], { label: "2 kΩ" }),
    load ? resistor([M, T], [M, B], {}) + dot([M, T]) : wire([M, T], [M, 94]) + terminal([M, 94]) + terminal([M, 134]) + wire([M, 138], [M, B]),
    load ? text([M + 12, 146], "2 kΩ", { anchor: "start", size: 12.5 }) : "",
    wire([L, B], [R, B]),
    dot([M, B]),
    ground([M, B]),
    text([M, 14], v, { role: "volts", bold: true, size: 15 }),
  );
}

export const render = (): string =>
  [
    [circuit(true, false, true), "9 V on, 5 V off", "Superposition, first term"],
    [circuit(false, true, true), "5 V on, 9 V off", "Second term: 4.5 + 1.25 = 5.75 V"],
    [circuit(true, true, false), "Resistor out, both on", `Thevenin voltage. With both off, the resistance is 1 kΩ in parallel with 2 kΩ: ${si(seen(), "Ω")}.`],
  ]
    .map(([svg, what, use]) => `<div>${svg}<p><b>${what}</b>${use}</p></div>`)
    .join("");
