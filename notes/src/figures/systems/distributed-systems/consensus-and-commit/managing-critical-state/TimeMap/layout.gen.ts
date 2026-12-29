// Finds, for each leader, the angle at which every other place is drawn and the
// side its label goes on. Distances are fixed by the round trips, so only
// angles move: as little as possible from the compass bearing, until nothing
// overlaps. Run once: node layout.gen.ts > layout.json

import { PLACES, SIZE } from "./model.ts";
import { type Spot, RINGS, boxes, clash } from "./boxes.ts";

const WHERE: Record<string, [number, number]> = {
  California: [37.8, -122.4], Iowa: [41.6, -93.6], Toronto: [43.7, -79.4], Virginia: [37.4, -79],
  "São Paulo": [-23.6, -46.6], Ireland: [53.3, -6.3], Netherlands: [52.4, 4.9], Johannesburg: [-26.2, 28],
  Pune: [18.5, 73.9], Singapore: [1.3, 103.8], Tokyo: [35.7, 139.7], Sydney: [-33.9, 151.2],
};
const rad = Math.PI / 180;

function bearing(a: string, b: string): number {
  const [la, lo] = WHERE[a].map((x) => x * rad);
  const [lb, lp] = WHERE[b].map((x) => x * rad);
  const y = Math.sin(lp - lo) * Math.cos(lb);
  const x = Math.cos(la) * Math.sin(lb) - Math.sin(la) * Math.cos(lb) * Math.cos(lp - lo);
  return Math.atan2(y, x);
}

let seed = 7;
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

const layouts = PLACES.map((_, leader) => {
  const true_ = PLACES.map((p, i) => (i === leader ? 0 : bearing(PLACES[leader], p)));
  const cost = (s: Spot[]) => {
    let c = 0;
    s.forEach((a, i) => {
      if (i < PLACES.length && i !== leader) c += 8 * (1 - Math.cos(a.angle - true_[i]));
    });
    const b = boxes(leader, s);
    // Kept half a unit apart, so that rounding the angles can't make two things touch.
    for (const x of b) (x.x0 -= 0.5), (x.x1 += 0.5), (x.y0 -= 0.5), (x.y1 += 0.5);
    for (let i = 0; i < b.length; i++) for (let j = 0; j < i; j++) c += 6 * clash(b[i], b[j]);
    for (const x of b) c += 6 * (Math.max(0, 2 - x.x0) + Math.max(0, x.x1 - SIZE + 2) + Math.max(0, 2 - x.y0) + Math.max(0, x.y1 - SIZE + 2));
    return c;
  };
  let bestSpots: Spot[] = [];
  let bestCost = Infinity;
  for (let run = 0; run < 6; run++) {
    let now: Spot[] = [...true_.map((angle) => ({ angle, side: Math.floor(random() * 4) })), ...RINGS.map(() => ({ angle: Math.PI, side: 0 }))];
    let c = cost(now);
    for (let step = 0, T = 20; step < 60000; step++, T *= 0.9998) {
      const i = Math.floor(random() * now.length);
      const next = now.slice();
      const wide = random() < 0.2;
      next[i] = random() < 0.3 ? { ...now[i], side: Math.floor(random() * 4) } : { ...now[i], angle: now[i].angle + (random() - 0.5) * (wide ? 3 : 0.4) };
      const d = cost(next);
      if (d < c || random() < Math.exp((c - d) / T)) [now, c] = [next, d];
      if (c < bestCost) [bestSpots, bestCost] = [now, c];
    }
  }
  console.error(PLACES[leader], bestCost.toFixed(2), "worst turn", Math.max(...bestSpots.slice(0, PLACES.length).map((s, i) => (i === leader ? 0 : Math.acos(Math.cos(s.angle - true_[i])) / rad))).toFixed(0));
  return bestSpots.map((s) => [Math.round((Math.atan2(Math.sin(s.angle), Math.cos(s.angle)) / rad) * 10) / 10, s.side]);
});

console.log(JSON.stringify(layouts).replaceAll("]],", "]],\n"));
