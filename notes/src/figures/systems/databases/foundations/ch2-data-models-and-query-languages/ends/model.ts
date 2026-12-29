// Three ways to find the people born in one country who live on one continent,
// on a made-up tree of 605 places, and the rows each of them has to read.

export const FANOUT = 3;
export const LEVELS = 5; // continent, country, region, district, city
export const CITIES = 5 * FANOUT ** (LEVELS - 1);
export const MOST = 3000;
export const CROWDS = [1, 3, 10, 30, 100, 300, 1000, MOST];

export type Plan = "down" | "up" | "both";
export const PLANS: { id: Plan; label: string }[] = [
  { id: "down", label: "Down from the United States and down from Europe" },
  { id: "up", label: "Up from every person" },
  { id: "both", label: "Down from the United States, then up from whoever was born there" },
];

export type Person = [born: number, lives: number]; // city numbers, left to right

/** A fixed random crowd; a smaller one is the start of a larger one. */
export function crowd(n: number): Person[] {
  let s = 56;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: n }, () => [Math.floor(next() * CITIES), Math.floor(next() * CITIES)] as Person);
}

/** Cities under one place, at a level. */
export const width = (level: number): number => FANOUT ** (LEVELS - 1 - level);
const USA = { level: 1, index: 0 };
const EUROPE = { level: 0, index: 1 };
const inside = (city: number, p: { level: number; index: number }) => Math.floor(city / width(p.level)) === p.index;

export interface Walk {
  /** Places read, per level, by their number from the left. */
  places: Set<number>[];
  /** People whose birthplace, or home, was read. */
  born: Set<number>;
  lives: Set<number>;
  rows: number;
  answer: number[];
}

export function walk(plan: Plan, people: Person[]): Walk {
  const places = Array.from({ length: LEVELS }, () => new Set<number>());
  const born = new Set<number>();
  const lives = new Set<number>();
  let rows = 0;
  const down = (p: { level: number; index: number }) => {
    let layer = [p.index];
    for (let level = p.level; level < LEVELS; level++) {
      for (const i of layer) places[level].add(i);
      rows += layer.length;
      layer = layer.flatMap((i) => Array.from({ length: FANOUT }, (_, k) => i * FANOUT + k));
    }
  };
  const up = (city: number) => {
    for (let level = LEVELS - 1; level >= 0; level--) {
      places[level].add(Math.floor(city / width(level)));
      rows++;
    }
  };
  const bornInUsa = people.flatMap(([b], i) => (inside(b, USA) ? [i] : []));
  if (plan === "up") {
    people.forEach(([b, l], i) => {
      born.add(i);
      lives.add(i);
      up(b);
      up(l);
    });
  } else {
    down(USA);
    bornInUsa.forEach((i) => born.add(i));
    rows += bornInUsa.length;
    if (plan === "down") {
      down(EUROPE);
      people.forEach(([, l], i) => {
        if (inside(l, EUROPE)) {
          lives.add(i);
          rows++;
        }
      });
    } else
      for (const i of bornInUsa) {
        lives.add(i);
        up(people[i][1]);
      }
  }
  return { places, born, lives, rows, answer: bornInUsa.filter((i) => inside(people[i][1], EUROPE)) };
}
