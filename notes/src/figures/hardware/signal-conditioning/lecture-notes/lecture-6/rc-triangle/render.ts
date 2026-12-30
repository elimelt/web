// The loop's voltages as arrows, tip to tail, and beside them the length of the
// two short arrows at every frequency.

import { drawing, text, type Point } from "#lib/schematic.ts";
import { CUTOFF, INK, arrow, arrows, peak, tint, word } from "../rc.ts";

export const LOW = 30;
export const HIGH = 30000;
export const START = 1000;
/** Three round-looking digits, which are also what is solved. */
export const tidy = (hertz: number): number => Number(Math.min(HIGH, Math.max(LOW, hertz)).toPrecision(3));
export const name = (hertz: number): string => (hertz < 1000 ? `${hertz} Hz` : `${hertz / 1000} kHz`);

const O: Point = [55, 56];
const LONG = 250;
export const corner = (hertz: number): Point => {
  const c = arrows(hertz).c;
  return [O[0] + LONG * c.re, O[1] - LONG * c.im];
};
/** The frequency whose corner lies in the direction of a point: there tan(angle) is f over the cutoff. */
export function pulled([x, y]: Point): number {
  const [dx, dy] = [x - O[0], y - O[1]];
  return tidy(dx <= 0 ? HIGH : (Math.max(dy, 0) / dx) * CUTOFF);
}

export function triangle(hertz: number): string {
  const z = arrows(hertz);
  const [r, c] = [peak(z.r), peak(z.c)];
  const P: Point = [O[0] + LONG, O[1]];
  const K = corner(hertz);
  const mid: Point = [O[0] + LONG / 2, O[1]];
  /** Outside the triangle, on the line from the middle of the circle through the middle of a side. */
  const outside = (a: Point, b: Point): Point => {
    const m: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const n = Math.hypot(m[0] - mid[0], m[1] - mid[1]) || 1;
    const [nx, ny] = [(m[0] - mid[0]) / n, (m[1] - mid[1]) / n];
    // Far enough for a word of 50 by 18 to clear the arrow.
    const far = Math.abs(nx) * 25 + Math.abs(ny) * 9 + 8;
    return [m[0] + nx * far, m[1] + ny * far];
  };
  const unit = (to: Point): Point => {
    const n = Math.hypot(to[0] - K[0], to[1] - K[1]) || 1;
    return [((to[0] - K[0]) / n) * 16, ((to[1] - K[1]) / n) * 16];
  };
  const [u, v] = [unit(O), unit(P)];
  /** The arrowhead stops at the edge of the handle. */
  const short: Point = [K[0] + u[0] * 0.38, K[1] + u[1] * 0.38];
  const square = Math.min(r, c) * LONG > 34 ? `<path d="M${(K[0] + u[0]).toFixed(1)} ${(K[1] + u[1]).toFixed(1)}l${v[0].toFixed(1)} ${v[1].toFixed(1)}l${(-u[0]).toFixed(1)} ${(-u[1]).toFixed(1)}" style="stroke:var(--ink-3)" stroke-width="1.2"/>` : "";
  const label = (which: "c" | "r", at: Point): string => word(which, at, `${peak(z[which]).toFixed(2)} V`, { size: 15.5, bold: true, halo: true });
  return drawing(
    [360, 220],
    `The source's 1 volt as a level arrow. The capacitor's arrow, ${c.toFixed(2)} volts, and the resistor's, ${r.toFixed(2)} volts, lead from its start to its tip by way of a corner on a half circle, where they meet at a right angle.`,
    `<path d="M${O[0]} ${O[1]}A${LONG / 2} ${LONG / 2} 0 0 0 ${P[0]} ${P[1]}" style="stroke:var(--ink-3)" stroke-width="1.2" stroke-dasharray="2 5"/>`,
    tint("source", arrow(O, P, 2.6)),
    text([mid[0], O[1] - 17], "source, 1.00 V", { size: 14 }),
    square,
    tint("c", arrow(O, short, 2.8)),
    tint("r", arrow(K, P, 2.8)),
    label("c", outside(O, K)),
    label("r", outside(K, P)),
    `<g class="rt-corner" data-part="corner" role="img" aria-label="The corner, to drag"><circle cx="${K[0].toFixed(1)}" cy="${K[1].toFixed(1)}" r="22" fill="transparent" stroke="none"/><circle cx="${K[0].toFixed(1)}" cy="${K[1].toFixed(1)}" r="6" style="fill:var(--accent);stroke:var(--paper)" stroke-width="1.6"/></g>`,
  );
}

export const PLOT = { left: 34, right: 346, width: 360 };
const [T, B] = [34, 200];
const span = Math.log(HIGH / LOW);
const x = (hertz: number): number => PLOT.left + (Math.log(hertz / LOW) / span) * (PLOT.right - PLOT.left);
const y = (v: number): number => B - v * (B - T);

export function curves(hertz: number): string {
  const curve = (n: "r" | "c"): string => {
    const d = Array.from({ length: 61 }, (_, i) => LOW * Math.exp((span * i) / 60)).map((f, i) => `${i ? "L" : "M"}${x(f).toFixed(1)} ${y(peak(arrows(f)[n])).toFixed(1)}`);
    return `<path d="${d.join("")}" style="stroke:${INK[n]}" stroke-width="2.3"/>`;
  };
  const z = arrows(hertz);
  const at = x(hertz);
  const grid = [0, 0.5, 1].map((v) => `<path d="M${PLOT.left} ${y(v)}H${PLOT.right}" style="stroke:var(${v ? "--rule" : "--ink-3"})" stroke-width="1"/>${text([PLOT.left - 8, y(v)], v === 1 ? "1 V" : String(v), { size: 12, role: "dim", anchor: "end" })}`).join("");
  const ticks = [100, 1000, 10000].map((f) => text([x(f), B + 15], name(f), { size: 12, role: "dim" })).join("");
  const dots = (["r", "c"] as const).map((n) => `<circle cx="${at.toFixed(1)}" cy="${y(peak(z[n])).toFixed(1)}" r="4.4" style="fill:${INK[n]};stroke:var(--paper)" stroke-width="1.4"/>`).join("");
  return drawing(
    [PLOT.width, 236],
    `Peak voltage against frequency. The capacitor's falls from 1 volt towards 0 and the resistor's rises from 0 towards 1. They cross at ${Math.round(CUTOFF)} hertz, at 0.71 volts. The cursor stands at ${name(hertz)}.`,
    grid,
    ticks,
    curve("c"),
    curve("r"),
    `<path d="M${at.toFixed(1)} ${T - 8}V${B}" style="stroke:var(--accent)" stroke-width="1.4"/><circle cx="${at.toFixed(1)}" cy="${T - 10}" r="5.5" style="fill:var(--accent)" stroke="none"/>`,
    // After the cursor's line, so that the line never runs through a word.
    word("c", [PLOT.left + 5, y(1) + 17], "capacitor", { size: 13, halo: true, anchor: "start" }),
    word("r", [PLOT.right, y(1) + 17], "resistor", { size: 13, halo: true, anchor: "end" }),
    dots,
    text([Math.min(PLOT.right - 26, Math.max(PLOT.left + 22, at)), T - 25], name(hertz), { bold: true, size: 14.5 }),
  );
}

export function said(hertz: number): string {
  const z = arrows(hertz);
  const [r, c] = [peak(z.r), peak(z.c)];
  return `Sum of the two peaks: <b>${(r + c).toFixed(2)} V</b>`;
}
export const spoken = (hertz: number): string => {
  const z = arrows(hertz);
  return `${name(hertz)}: capacitor ${peak(z.c).toFixed(2)} volts, resistor ${peak(z.r).toFixed(2)} volts`;
};
/** The slider counts in hundredths of a factor e. */
export const toStep = (hertz: number): number => Math.round(Math.log(hertz / LOW) * 100);
export const fromStep = (step: number): number => tidy(LOW * Math.exp(step / 100));

export const render = (hertz = START): string => `<div class="rt-arrows"><div data-part="triangle">${triangle(hertz)}</div></div>
<p class="rt-sum" data-part="sum">${said(hertz)}</p>
<div class="rt-curves"><div data-part="curves">${curves(hertz)}</div><input data-part="frequency" type="range" min="0" max="${toStep(HIGH)}" step="1" value="${toStep(hertz)}" aria-label="Frequency" aria-valuetext="${spoken(hertz)}" disabled></div>`;
