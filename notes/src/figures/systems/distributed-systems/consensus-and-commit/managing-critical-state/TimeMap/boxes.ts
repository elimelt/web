// Where things stand on the map, and the space each takes. Shared by the
// drawing, the search for a layout and the test that nothing overlaps.

import { PLACES, SIZE, radius, rtt } from "./model.ts";

/** Direction from the leader (radians, clockwise from up) and side of the label: right, left, above, below. */
export interface Spot {
  angle: number;
  side: number;
}
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** What it belongs to; things of one place may touch. */
  of: number;
}

export const RINGS = [20, 100, 200, 300];
export const TYPE = 13;
const DOT = 13;
const MID = SIZE / 2;

export const wide = (text: string): number => text.length * TYPE * 0.53 + 4;

export const at = (ms: number, angle: number): [number, number] => [MID + radius(ms) * Math.sin(angle), MID - radius(ms) * Math.cos(angle)];

export function spotAt(leader: number, spots: Spot[], p: number): [number, number] {
  return p === leader ? [MID, MID] : at(rtt(leader, p), spots[p].angle);
}

/** Text anchor and offset of a label, by side. */
const LABEL = [
  { dx: DOT, dy: 4.5, anchor: "start" },
  { dx: -DOT, dy: 4.5, anchor: "end" },
  { dx: 0, dy: -DOT - 2, anchor: "middle" },
  { dx: 0, dy: DOT + 11, anchor: "middle" },
] as const;

/** Where a label starts from its place. The leader's stands farther off, clear of the replicas around it. */
export function labelAt(side: number, middle: boolean): { dx: number; dy: number; anchor: "start" | "end" | "middle" } {
  const { dx, dy, anchor } = LABEL[side];
  return { dx: dx + (middle ? 5 * Math.sign(dx) : 0), dy: dy + (middle && !dx ? 5 * Math.sign(dy) : 0), anchor };
}

export function labelBox(x: number, y: number, side: number, text: string, of: number, middle = false): Box {
  const w = wide(text);
  const { dx, dy, anchor } = labelAt(side, middle);
  const x0 = x + dx - (anchor === "start" ? 0 : anchor === "end" ? w : w / 2);
  return { x0, x1: x0 + w, y0: y + dy - 11, y1: y + dy + 4, of };
}

export const RING_TEXT = (ms: number): string => `${ms} ms`;

export function boxes(leader: number, spots: Spot[]): Box[] {
  const out: Box[] = [];
  PLACES.forEach((name, p) => {
    const [x, y] = spotAt(leader, spots, p);
    const r = p === leader ? 16 : 12;
    out.push({ x0: x - r, x1: x + r, y0: y - r, y1: y + r, of: p });
    out.push(labelBox(x, y, spots[p].side, name, p, p === leader));
  });
  RINGS.forEach((ms, i) => {
    const [x, y] = at(ms, spots[PLACES.length + i].angle);
    const w = wide(RING_TEXT(ms));
    out.push({ x0: x - w / 2, x1: x + w / 2, y0: y - 8, y1: y + 7, of: 100 + i });
  });
  return out;
}

/** How deep two boxes of different things overlap, in units of the map. */
export function clash(a: Box, b: Box): number {
  if (a.of === b.of) return 0;
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return w > 0 && h > 0 ? 2 + Math.min(w, h) : 0;
}
