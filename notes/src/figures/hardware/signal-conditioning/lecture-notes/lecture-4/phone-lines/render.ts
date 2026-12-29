// A phone on standby and the resistor that stands in for it: current against
// battery voltage. A still drawing, computed from E's 2900 mAh over 384 h.

import { drawing, text, type Point } from "#lib/schematic.ts";

export const VOLTS = 3.8;
export const AMPS = 2.9 / 384;
export const OHMS = VOLTS / AMPS;
export const WATTS = VOLTS * AMPS;
export const resistorAmps = (v: number): number => v / OHMS;
export const phoneAmps = (v: number): number => WATTS / v;

const [L, R, T, B] = [40, 340, 16, 214];
const x = (v: number): number => L + (v / 5) * (R - L);
const y = (a: number): number => B - (a / 0.016) * (B - T);
const path = (f: (v: number) => number, from: number, to: number): string =>
  Array.from({ length: 61 }, (_, i) => from + ((to - from) * i) / 60)
    .map((v, i) => `${i ? "L" : "M"}${x(v).toFixed(1)} ${y(f(v)).toFixed(1)}`)
    .join("");
const mark = (v: number, a: number): string => `<circle cx="${x(v).toFixed(1)}" cy="${y(a).toFixed(1)}" r="3.6" fill="currentColor" stroke="none"/>`;
const at = (v: number, a: number, dx: number, dy: number): Point => [x(v) + dx, y(a) + dy];

export function render(): string {
  const ticksX = [0, 1, 2, 3.4, VOLTS, 5].map((v) => text([x(v), B + 13], String(v), { size: 12, role: v > 3 && v < 4 ? "ink" : "dim" })).join("");
  const ticksY = [0, 5, 10, 15].map((ma) => `${ma ? `<path d="M${L} ${y(ma / 1000)}H${R}" style="stroke:var(--rule)" stroke-width="1"/>` : ""}${text([L - 7, y(ma / 1000)], String(ma), { size: 12, role: "dim", anchor: "end" })}`).join("");
  const low = 3.4;
  return drawing(
    [360, 250],
    `Current against battery voltage. A 503 ohm resistor's current rises in a straight line from zero. A constant 28.7 milliwatt load's falls along a curve. They cross at 3.8 volts and 7.55 milliamps; at 3.4 volts the resistor takes 6.76 and the phone 8.44 milliamps.`,
    ticksY,
    `<path d="M${L} ${B}H${R}" style="stroke:var(--ink-3)" stroke-width="1"/>`,
    ticksX,
    text([R, B + 30], "battery, V", { size: 12, role: "dim", anchor: "end" }),
    text([L - 26, T - 6], "current, mA", { size: 12, role: "dim", anchor: "start" }),
    `<path d="M${x(low).toFixed(1)} ${B}V${y(phoneAmps(low)).toFixed(1)}M${x(VOLTS).toFixed(1)} ${B}V${y(AMPS).toFixed(1)}" stroke-width="1" stroke-dasharray="2 4" style="stroke:var(--ink-3)"/>`,
    `<path d="${path(resistorAmps, 0, 5)}" style="stroke:var(--ink-3)" stroke-width="2"/>`,
    `<path d="${path(phoneAmps, WATTS / 0.0155, 5)}" style="stroke:var(--c-orange)" stroke-width="2.4"/>`,
    text(at(1.0, resistorAmps(1.0), 14, 12), `${Math.round(OHMS)} Ω resistor`, { anchor: "start", role: "dim" }),
    text(at(2.3, phoneAmps(2.3), 10, -5), "phone, at a steady 28.7 mW", { anchor: "start", role: "amps" }),
    mark(VOLTS, AMPS),
    `<g style="color:var(--c-orange)">${mark(low, phoneAmps(low))}</g><g style="color:var(--ink-3)">${mark(low, resistorAmps(low))}</g>`,
    text(at(VOLTS, AMPS, 15, 0), "7.55", { anchor: "start", size: 12.5 }),
    text(at(low, phoneAmps(low), -14, 0), "8.44", { anchor: "end", size: 12.5, role: "amps" }),
    text(at(low, resistorAmps(low), -8, -6), "6.76", { anchor: "end", size: 12.5, role: "dim" }),
  );
}
