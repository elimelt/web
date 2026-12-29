// Markup for the network: resistors and wires that follow their dots, and an
// ohmmeter clipped to two of them.

import { drawing, resistor, si, text, type Point } from "#lib/schematic.ts";
import { FIRST, LAYOUTS, NETS, joins, ohms, type Layout, type NetName } from "./model.ts";

const r1 = (n: number): string => String(Math.round(n * 10) / 10);
const at = ([x, y]: Point): string => `${r1(x)} ${r1(y)}`;
const line = (d: string, extra = ""): string => `<path d="${d}"${extra}/>`;
/** The two nodes of the chain, once they are coloured. */
const TINT: Record<string, string> = { A: "var(--c-purple)", B: "var(--c-green)" };
const BODY = 38;

/** Bodies that would lie on each other push each other aside, half the way each. */
function lanes(name: NetName, layout: Layout): Record<string, number> {
  const bodies = NETS[name].resistors.map(({ id, a, b }) => ({ id, x: (layout[a][0] + layout[b][0]) / 2, y: (layout[a][1] + layout[b][1]) / 2 }));
  return Object.fromEntries(
    bodies.map((me, i) => [
      me.id,
      bodies.reduce((sum, other, j) => {
        const gap = i === j ? Infinity : Math.hypot(me.x - other.x, me.y - other.y);
        const above = Math.abs(me.y - other.y) > 6 ? me.y < other.y : i < j;
        return gap < 50 ? sum + ((above ? 1 : -1) * (50 - gap)) / 2 : sum;
      }, 0),
    ]),
  );
}

function part(a: Point, b: Point, ohm: number, lane: number, tints: string[], centre: Point): string {
  // Always drawn from left to right, so that lanes don't swap.
  if (b[0] < a[0] || (b[0] === a[0] && b[1] < a[1])) return part(b, a, ohm, lane, [tints[1], tints[0]], centre);
  const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u: Point = far > 0.5 ? [(b[0] - a[0]) / far, (b[1] - a[1]) / far] : [1, 0];
  const n: Point = [u[1], -u[0]];
  // Too close for the body: it stands off to one side.
  const off = lane || (far < 56 ? (56 - far) * 0.62 : 0);
  const mid: Point = [(a[0] + b[0]) / 2 + n[0] * off, (a[1] + b[1]) / 2 + n[1] * off];
  const from: Point = [mid[0] - (u[0] * BODY) / 2, mid[1] - (u[1] * BODY) / 2];
  const to: Point = [mid[0] + (u[0] * BODY) / 2, mid[1] + (u[1] * BODY) / 2];
  // The label stands clear of the body, whichever way that leans.
  // It sits above, or below when the part is at the bottom of the drawing.
  const low = (mid[0] - centre[0]) * n[0] + (mid[1] - centre[1]) * n[1] < -24;
  const clear = (10 + 22 * Math.abs(n[0]) + 8 * Math.abs(n[1])) * (low ? -1 : 1);
  const words: Point = [mid[0] + n[0] * clear, mid[1] + n[1] * clear];
  return (
    line(`M${at(a)}L${at(from)}`, ` style="stroke:${tints[0]}"`) +
    line(`M${at(to)}L${at(b)}`, ` style="stroke:${tints[1]}"`) +
    resistor(from, [from[0] + u[0] * (BODY + 0.001), from[1] + u[1] * (BODY + 0.001)]) +
    text(words, `${ohm} Ω`, { halo: true })
  );
}

/** A plain wire goes straight, or round a dot or a resistor that is in its way. */
function wire(a: Point, b: Point, others: Point[], side: number, tint: string): string {
  const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (far < 0.5) return "";
  const u: Point = [(b[0] - a[0]) / far, (b[1] - a[1]) / far];
  let bow = 0;
  for (const o of others) {
    const t = Math.min(far, Math.max(0, (o[0] - a[0]) * u[0] + (o[1] - a[1]) * u[1]));
    const d = Math.hypot(a[0] + u[0] * t - o[0], a[1] + u[1] * t - o[1]);
    if (t > 1 && t < far - 1) bow = Math.max(bow, 62 * (1 - d / 48));
  }
  const n: Point = [u[1] * side * bow * 1.34, -u[0] * side * bow * 1.34];
  const c1: Point = [a[0] + u[0] * far * 0.12 + n[0], a[1] + u[1] * far * 0.12 + n[1]];
  const c2: Point = [b[0] - u[0] * far * 0.12 + n[0], b[1] - u[1] * far * 0.12 + n[1]];
  return line(`M${at(a)}C${at(c1)} ${at(c2)} ${at(b)}`, ` class="dn-wire" style="stroke:${tint}"`);
}

const METER = { x: 180, y: 236, w: 112, h: 42 };
function ohmmeter(reading: string, ends: Point[]): string {
  const lead = (p: Point, side: number): string => {
    const jack: Point = [METER.x + (side * METER.w) / 2, METER.y];
    return line(`M${at(p)}C${at([p[0] + side * 40, p[1] + 44])} ${at([jack[0] + side * 70, METER.y])} ${at(jack)}`, ' class="dn-lead"') + `<circle cx="${jack[0]}" cy="${jack[1]}" r="3" fill="currentColor" stroke="none"/>`;
  };
  return `<g class="dn-meter">${lead(ends[0], -1)}${lead(ends[1], 1)}<rect x="${METER.x - METER.w / 2}" y="${METER.y - METER.h / 2}" width="${METER.w}" height="${METER.h}" rx="7"/></g>${text([METER.x, METER.y + 1], reading, { size: 19, bold: true })}`;
}

export const reading = (name: NetName, layout: Layout): string => si(ohms(NETS[name], layout), "Ω", 4);

export function scene(name: NetName, layout: Layout, coloured = false): string {
  const net = NETS[name];
  const node = Object.fromEntries(net.dots.map((d) => [d.id, d.node]));
  const tint = (id: string): string => (coloured && TINT[node[id]]) || "var(--ink)";
  const lane = lanes(name, layout);
  const value = reading(name, layout);
  const [middle, height] = [0, 1].map((i) => net.dots.reduce((sum, d) => sum + layout[d.id][i], 0) / net.dots.length);
  const dots = net.dots.map((d, i) => {
    const [x, y] = layout[d.id];
    const letter = name === "bridge" || coloured ? d.node : "";
    // Two letters on one spot: the later one goes below.
    const under = net.dots.slice(0, i).some((o) => o.node !== d.node && layout[o.id].join() === layout[d.id].join());
    const above = !under && !(name === "bridge" && d.id === "q");
    return `<g class="dn-dot" role="button" tabindex="0" data-dot="${d.id}" aria-label="Dot ${letter || d.id.slice(1)}: arrow keys move it" style="color:${tint(d.id)}"><circle cx="${r1(x)}" cy="${r1(y)}" r="21" fill="transparent" stroke="none"/><circle class="dn-halo" cx="${r1(x)}" cy="${r1(y)}" r="11"/><circle cx="${r1(x)}" cy="${r1(y)}" r="5.5" fill="currentColor" stroke="none"/>${letter ? text([x + (x > middle + 1 ? 15 : -15), y + (above ? -12 : 13)], letter, { bold: true, halo: true }).replaceAll("fill:var(--ink)", "fill:currentColor") : ""}</g>`;
  });
  return drawing(
    [360, 262],
    name === "chain"
      ? `Resistors of 100, 300 and 150 ohms between four dots. A wire joins the first dot to the third, another the second to the fourth. An ohmmeter on the first and last dot reads ${value}.`
      : `A bridge of five resistors: 100 and 300 ohms from A over p to B, 300 and 100 over q, and 150 between p and q. An ohmmeter from A to B reads ${value}.`,
    ohmmeter(value, net.leads.map((id) => layout[id])),
    ...net.wires.map((w) => {
      const inTheWay = net.dots.filter((d) => d.id !== w.a && d.id !== w.b).map((d) => layout[d.id]);
      for (const { a, b } of net.resistors) inTheWay.push([(layout[a][0] + layout[b][0]) / 2, (layout[a][1] + layout[b][1]) / 2]);
      return wire(layout[w.a], layout[w.b], inTheWay, w.side, tint(w.a));
    }),
    ...net.resistors.map((r) => part(layout[r.a], layout[r.b], r.ohms, lane[r.id], [tint(r.a), tint(r.b)], [middle, height])),
    ...dots,
  ).replace('role="img"', 'role="group"');
}

/** One line about what the reader has just done. */
export function says(name: NetName, layout: Layout, moved = false): string {
  const how = joins(NETS[name], layout);
  if (how === "different") {
    if (!ohms(NETS[name], layout)) return "The two ends are joined: a short, and no resistor matters.";
    const five = NETS.bridge.resistors[4];
    const across = name === "bridge" && layout[five.a].join() === layout[five.b].join();
    return across ? "p and q are one dot now, and the 150 Ω has both ends on it: it does nothing." : "Two dots that weren’t joined are joined now: another circuit.";
  }
  if (how === "same") return "These dots were joined already, so nothing changes.";
  if (moved) return `Moved, and still ${reading(name, layout)}.`;
  return name === "chain" ? "The wires have no resistance of their own." : "Four dots, and no plain wire between any two.";
}

export const render = (name: NetName): string =>
  `<div data-part="drawing">${scene(name, LAYOUTS[name][FIRST[name]])}</div><p class="dn-says" data-part="says" aria-live="polite">${says(name, LAYOUTS[name][FIRST[name]])}</p>`;
