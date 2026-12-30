// 1 kΩ in series with 1 µF on 1 V at 1000 rad/s: voltage and current as two
// arrows, and the same two as waves. A still drawing.

import { degrees, drawing, size, solveAc, text, type Point } from "#lib/schematic.ts";

export const OMEGA = 1000;
const answer = solveAc(
  [
    { id: "s", kind: "V", a: "in", b: "0", value: 1 },
    { id: "r", kind: "R", a: "in", b: "mid", value: 1000 },
    { id: "c", kind: "C", a: "mid", b: "0", value: 1e-6 },
  ],
  OMEGA,
);
const I = answer.through("r");
/** Milliamps at the peak, and degrees ahead of the voltage. */
export const peak = size(I) * 1000;
export const lead = degrees(I);
export const watts = { taken: answer.power("r") + answer.power("c"), product: (size(I) * 1) / 2 };

const rad = Math.PI / 180;
const O: Point = [24, 118];
const LONG = 84;
const arrow = (long: number, turned: number, colour: string): string => {
  const [x, y] = [O[0] + long * Math.cos(turned * rad), O[1] - long * Math.sin(turned * rad)];
  return `<g style="color:var(${colour})"><path d="M${O[0]} ${O[1]}L${x.toFixed(1)} ${y.toFixed(1)}" stroke-width="2.4"/><path transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${-turned})" d="M2 0L-9 -4.6V4.6Z" fill="currentColor" stroke="none"/></g>`;
};

const [X0, X1, MID, HIGH] = [150, 350, 96, 62];
const x = (turned: number): number => X0 + ((turned + 90) / 450) * (X1 - X0);
const wave = (high: number, ahead: number, colour: string): string => {
  let d = "";
  for (let t = -90; t <= 360; t += 5) d += `${d ? "L" : "M"}${x(t).toFixed(1)} ${(MID - high * HIGH * Math.cos((t + ahead) * rad)).toFixed(1)}`;
  return `<path d="${d}" fill="none" style="stroke:var(${colour})" stroke-width="2.2"/>`;
};
const drop = (t: number, from: number): string => `<path d="M${x(t).toFixed(1)} ${from.toFixed(1)}V24" style="stroke:var(--ink-3)" stroke-width="1" stroke-dasharray="2 3"/>`;

export function render(): string {
  const arc = 34;
  return drawing(
    [360, 178],
    `The current's arrow, ${peak.toFixed(3)} milliamps, points ${lead.toFixed(0)} degrees ahead of the voltage's, 1 volt. As waves, the current peaks an eighth of a cycle before the voltage.`,
    `<path d="M${O[0] + arc} ${O[1]}A${arc} ${arc} 0 0 0 ${(O[0] + arc * Math.cos(lead * rad)).toFixed(1)} ${(O[1] - arc * Math.sin(lead * rad)).toFixed(1)}" style="stroke:var(--ink-3)" stroke-width="1"/>`,
    text([O[0] + 48, O[1] - 17], `${lead.toFixed(0)}°`, { size: 12.5, role: "dim" }),
    arrow(LONG, 0, "--c-blue"),
    arrow(LONG * peak, lead, "--c-orange"),
    text([O[0] + 46, O[1] + 18], "V, 1 V", { role: "volts" }),
    text([O[0] + 34, O[1] - 60], "I, 0.707 mA", { role: "amps" }),
    `<path d="M${X0} ${MID}H${X1}" style="stroke:var(--rule)" stroke-width="1"/>`,
    drop(-lead, MID - peak * HIGH),
    drop(0, MID - HIGH),
    wave(1, 0, "--c-blue"),
    wave(peak, lead, "--c-orange"),
    text([x(0) + 7, 22], "I peaks 45° earlier", { anchor: "start", size: 12.5, role: "dim" }),
    text([X1, MID + 78], "time", { anchor: "end", size: 12.5, role: "dim" }),
  );
}
