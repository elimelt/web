// One spanning tree over Abilene, the research backbone of 2005: 11 cities, 14
// links. Every city keeps its shortest way to the root and no other link. No
// DOM. The reference is spanning.py in the note's experiments.

export const CITIES: [string, number, number][] = [
  ["Seattle", 47.61, -122.33], ["Sunnyvale", 37.37, -122.04], ["Los Angeles", 34.05, -118.24], ["Denver", 39.74, -104.99],
  ["Kansas City", 39.1, -94.58], ["Houston", 29.76, -95.37], ["Atlanta", 33.75, -84.39], ["Indianapolis", 39.77, -86.16],
  ["Chicago", 41.88, -87.63], ["Washington", 38.91, -77.04], ["New York", 40.71, -74.01],
];
export const NAMES = CITIES.map(([n]) => n);
export const LINKS: [number, number][] = [[0, 1], [0, 3], [1, 2], [1, 3], [2, 5], [3, 4], [4, 5], [4, 7], [5, 6], [6, 9], [6, 7], [7, 8], [8, 10], [9, 10]];

function km(a: number, b: number): number {
  const [la, lo, lb, ob] = [CITIES[a][1], CITIES[a][2], CITIES[b][1], CITIES[b][2]].map((d) => (d * Math.PI) / 180);
  const h = Math.sin((lb - la) / 2) ** 2 + Math.cos(la) * Math.cos(lb) * Math.sin((ob - lo) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
export const KM = LINKS.map(([a, b]) => km(a, b));

/** For every city, the city before it on its shortest way from the root. */
function parents(root: number): (number | null)[] {
  const best = NAMES.map((_, v) => (v === root ? 0 : Infinity));
  const before: (number | null)[] = NAMES.map(() => null);
  const open = new Set(NAMES.keys());
  while (open.size) {
    const v = [...open].reduce((a, b) => (best[b] < best[a] ? b : a));
    open.delete(v);
    LINKS.forEach(([a, b], i) => {
      const to = a === v ? b : b === v ? a : -1;
      if (to >= 0 && best[v] + KM[i] < best[to]) {
        best[to] = best[v] + KM[i];
        before[to] = v;
      }
    });
  }
  return before;
}

export interface Tree {
  root: number;
  /** The links that carry nothing. */
  dark: number[];
  /** Of the cities joined by a dark link, the two that are sent furthest round for their distance. */
  worst: { link: number; path: number[]; km: number };
}

export function tree(root: number): Tree {
  const before = parents(root);
  const used = (i: number): boolean => before[LINKS[i][0]] === LINKS[i][1] || before[LINKS[i][1]] === LINKS[i][0];
  const dark = LINKS.map((_, i) => i).filter((i) => !used(i));
  const up = (v: number): number[] => (before[v] === null ? [v] : [v, ...up(before[v]!)]);
  const detours = dark.map((link) => {
    const [x, y] = [up(LINKS[link][0]), up(LINKS[link][1])];
    const meet = x.find((v) => y.includes(v))!;
    const path = [...x.slice(0, x.indexOf(meet) + 1), ...y.slice(0, y.indexOf(meet)).reverse()];
    const length = path.slice(1).reduce((s, v, i) => s + KM[LINKS.findIndex(([a, b]) => (a === v && b === path[i]) || (b === v && a === path[i]))], 0);
    return { link, path, km: length };
  });
  return { root, dark, worst: detours.reduce((a, b) => (b.km / KM[b.link] > a.km / KM[a.link] ? b : a)) };
}
