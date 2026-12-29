// The seat belt light as a circuit. A still drawing.

import { gate, type Point } from "#lib/gates.ts";

const poly = (p: Point[]): string => `<path class="bl-wire" d="M${p.map((q) => q.join(" ")).join("L")}"/>`;

export function render(): string {
  const driver = gate({ kind: "not", x: 176, y: 30 });
  const passenger = gate({ kind: "not", x: 176, y: 114 });
  const and = gate({ kind: "and", x: 226, y: 108 });
  const or = gate({ kind: "or", x: 298, y: 66 });
  const lamp: Point = [376, 66];
  const names: [string, number][] = [["driver’s belt fastened", 30], ["passenger seated", 78], ["passenger’s belt fastened", 114]];
  const seat: Point = [168, 78];
  const wires = [
    [[168, 30], driver.in[0]],
    [seat, [212, 78], [212, and.in[0][1]], and.in[0]],
    [[168, 114], passenger.in[0]],
    [passenger.out, and.in[1]],
    [driver.out, [284, 30], [284, or.in[0][1]], or.in[0]],
    [and.out, [284, 108], [284, or.in[1][1]], or.in[1]],
    [or.out, lamp],
  ] as Point[][];
  return `<svg viewBox="-8 8 436 134" role="img" aria-label="The driver’s belt through a NOT, and the passenger’s belt through a NOT and an AND with passenger seated, meet in an OR that drives the light.">${wires.map(poly).join("")}${names.map(([t, y]) => `<text x="162" y="${y}" dy="0.35em" text-anchor="end">${t}</text>`).join("")}${[driver, passenger, and, or].map((g) => g.svg).join("")}<text class="bl-gate" x="${187}" y="54" text-anchor="middle">NOT</text><text class="bl-gate" x="187" y="137" text-anchor="middle">NOT</text><text class="bl-gate" x="246" y="137" text-anchor="middle">AND</text><text class="bl-gate" x="316" y="96" text-anchor="middle">OR</text><g class="bl-lamp"><circle cx="376" cy="66" r="11"/><path d="M368.2 58.2l15.6 15.6m0-15.6l-15.6 15.6"/></g><text x="395" y="66" dy="0.35em">light</text></svg>`;
}
