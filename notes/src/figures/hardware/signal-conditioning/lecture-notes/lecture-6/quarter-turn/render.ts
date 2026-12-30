// A turning arrow, the way its tip moves, and that motion moved to the
// middle: the derivative is the arrow a quarter turn on. Below, the shadows of
// both on a level line, which are the voltage and the current at this moment.

import { drawing, text, type Point } from "#lib/schematic.ts";
import { arrow, tint, word } from "../rc.ts";

export const START = 28;
export const SIZE: Point = [400, 326];
export const O: Point = [200, 134];
const RADIUS = 92;
/** The current's arrow has its own scale, amps and not volts, so its length is free. */
const CURRENT = 52;
const ROWS = { voltage: 276, current: 298 };

const rad = (deg: number): number => (deg * Math.PI) / 180;
const out = (deg: number, r: number, from: Point = O): Point => [from[0] + r * Math.cos(rad(deg)), from[1] - r * Math.sin(rad(deg))];
const at = (p: Point): string => p.map((n) => n.toFixed(1)).join(" ");
/** The voltage and its rate of change, each as a share of its own peak. */
export const now = (deg: number): { voltage: number; current: number } => ({ voltage: Math.cos(rad(deg)), current: Math.cos(rad(deg + 90)) });
/** Beside an arrow from the middle, on the side away from the other one, far enough for a word of this half width. */
function beside(deg: number, r: number, side: number, half: number): Point {
  const [x, y] = out(deg, r);
  const [nx, ny] = [Math.cos(rad(deg + side)), -Math.sin(rad(deg + side))];
  const far = Math.abs(nx) * half + Math.abs(ny) * 9 + 6;
  return [x + nx * far, y + ny * far];
}
/** The middle of the word at the end of the pale arrow. */
export function headingWord(deg: number): Point {
  const end = out(deg + 90, CURRENT, out(deg, RADIUS));
  const n = Math.hypot(end[0] - O[0], end[1] - O[1]);
  const [ux, uy] = [(end[0] - O[0]) / n, (end[1] - O[1]) / n];
  const far = Math.abs(ux) * 26 + Math.abs(uy) * 9 + 5;
  return [end[0] + ux * far, end[1] + uy * far];
}
/** Degrees of the direction in which a point lies. */
export const pulled = ([x, y]: Point): number => (Math.round((Math.atan2(O[1] - y, x - O[0]) * 180) / Math.PI) + 360) % 360;

export function turning(deg: number): string {
  const tip = out(deg, RADIUS);
  const amp = out(deg + 90, CURRENT);
  const amps = (svg: string): string => `<g style="color:var(--c-orange)">${svg}</g>`;
  const [a, b, c] = [out(deg, 11), out(deg, 11, out(deg + 90, 11)), out(deg + 90, 11)];
  const fall = (from: Point, to: number): string => `<path d="M${at(from)}V${to}" style="stroke:var(--ink-3)" stroke-width="1" stroke-dasharray="1.5 4"/>`;
  const bar = (x: number, y: number): string => `<path d="M${O[0]} ${y}H${x.toFixed(1)}" stroke-width="6" stroke-linecap="butt"/>`;
  const level = (y: number): string => `<path d="M${O[0] - RADIUS} ${y}H${O[0] + RADIUS}" style="stroke:var(--rule)" stroke-width="1.2"/>`;
  return drawing(
    SIZE,
    `An arrow that turns about a point stands for the capacitor's voltage. Its tip moves at right angles to it. The same motion drawn from the middle is the current, a quarter turn ahead. ${spoken(deg)}`,
    `<circle cx="${O[0]}" cy="${O[1]}" r="${RADIUS}" style="stroke:var(--rule)" stroke-width="1.4"/>`,
    fall(tip, ROWS.voltage),
    fall(amp, ROWS.current),
    `<path d="M${at(out(deg - 56, RADIUS + 12))}A${RADIUS + 12} ${RADIUS + 12} 0 0 0 ${at(out(deg - 28, RADIUS + 12))}" style="stroke:var(--ink-3)" stroke-width="1.2"/>`,
    `<g style="color:var(--ink-3)">${arrow(out(deg - 30, RADIUS + 12), out(deg - 22, RADIUS + 12), 1.2)}</g>`,
    text(out(deg - 42, RADIUS + 24), "ω", { role: "dim", size: 15, halo: true }),
    `<path d="M${at(a)}L${at(b)}L${at(c)}" style="stroke:var(--ink-3)" stroke-width="1.2"/>`,
    amps(`<g opacity="0.5">${arrow(tip, out(deg + 90, CURRENT, tip), 1.8)}</g>`),
    amps(arrow(O, amp, 2.8)),
    tint("c", arrow(O, out(deg, RADIUS - 5), 2.8)),
    word("c", beside(deg, 54, -90, 25), "voltage", { size: 14, halo: true }),
    text(beside(deg + 90, 34, 90, 25), "current", { role: "amps", size: 14, halo: true }),
    text(headingWord(deg), "motion", { role: "dim", size: 12.5, halo: true }),
    level(ROWS.voltage),
    level(ROWS.current),
    tint("c", bar(tip[0], ROWS.voltage)),
    amps(bar(amp[0], ROWS.current)),
    `<path d="M${O[0]} ${ROWS.voltage - 8}V${ROWS.current + 8}" style="stroke:var(--ink-3)" stroke-width="1.2"/>`,
    word("c", [O[0] - RADIUS - 10, ROWS.voltage], "voltage now", { anchor: "end", size: 12.5 }),
    text([O[0] - RADIUS - 10, ROWS.current], "current now", { role: "amps", anchor: "end", size: 12.5 }),
    text([O[0], ROWS.current + 18], "0", { role: "dim", size: 12 }),
    // A minus and a plus, drawn as lines: text() can't set a lone "+".
    `<path d="M${O[0] - RADIUS} ${ROWS.current + 18}h7M${O[0] + RADIUS - 7} ${ROWS.current + 18}h7m-3.5 -3.5v7" style="stroke:var(--ink-3)" stroke-width="1.2"/>`,
    `<g class="qt-tip" data-part="tip" role="img" aria-label="The tip, to drag"><circle cx="${tip[0].toFixed(1)}" cy="${tip[1].toFixed(1)}" r="22" fill="transparent" stroke="none"/><circle cx="${tip[0].toFixed(1)}" cy="${tip[1].toFixed(1)}" r="6" style="fill:var(--accent);stroke:var(--paper)" stroke-width="1.6"/></g>`,
  );
}

export function spoken(deg: number): string {
  const n = now(deg);
  const share = (v: number): string => (Math.abs(v) < 0.005 ? "zero" : `${v < 0 ? "minus " : ""}${Math.round(Math.abs(v) * 100)}% of its peak`);
  return `At ${deg} degrees the voltage is ${share(n.voltage)} and the current ${share(n.current)}.`;
}
export const render = (deg = START): string => `<div data-part="turning">${turning(deg)}</div>
<input data-part="angle" type="range" min="0" max="360" step="2" value="${deg}" aria-label="Angle of the voltage's arrow" aria-valuetext="${spoken(deg)}" disabled>`;
