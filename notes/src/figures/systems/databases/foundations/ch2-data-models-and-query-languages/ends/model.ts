// Three ways to find the people born in one place who live on one continent, on
// a made-up tree of 1,705 places, and the rows each of them visits. A row
// counts again each time it is visited, as when SQL climbs with UNION ALL.

export const FANOUT = 4;
export const LEVELS = 5; // continent, country, region, district, city
export const CITIES = 5 * FANOUT ** (LEVELS - 1);
export const MOST = 3000;
export const CROWDS = [1, 3, 10, 30, 100, 300, 1000, MOST];

export type Plan = "down" | "up" | "both";
export const PLANS: { id: Plan; label: (from: string) => string }[] = [
  { id: "down", label: (from) => `Down from ${from} and down from Europe` },
  { id: "up", label: () => "Up from every person" },
  { id: "both", label: (from) => `Down from ${from}, then up from each person born there` },
];

/** Where the people asked for were born: a country, or the continent around it. */
export type Born = "us" | "na";
export const BORN: Record<Born, { name: string; level: number; index: number }> = {
  us: { name: "the United States", level: 1, index: 0 },
  na: { name: "North America", level: 0, index: 0 },
};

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
const EUROPE = { level: 0, index: 1 };
const inside = (city: number, p: { level: number; index: number }) => Math.floor(city / width(p.level)) === p.index;

export interface Walk {
  /** Places read, per level, by their number from the left. */
  places: Set<number>[];
  /** People whose birthplace, or home, was read. */
  born: Set<number>;
  lives: Set<number>;
  /** Rows visited: places and people, again at each visit. */
  rows: number;
  answer: number[];
}

export function walk(plan: Plan, people: Person[], from: Born): Walk {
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
  const start = BORN[from];
  const bornThere = people.flatMap(([b], i) => (inside(b, start) ? [i] : []));
  if (plan === "up") {
    people.forEach(([b, l], i) => {
      born.add(i);
      lives.add(i);
      rows++;
      up(b);
      up(l);
    });
  } else {
    down(start);
    bornThere.forEach((i) => born.add(i));
    rows += bornThere.length;
    if (plan === "down") {
      down(EUROPE);
      people.forEach(([, l], i) => {
        if (inside(l, EUROPE)) {
          lives.add(i);
          rows++;
        }
      });
    } else
      for (const i of bornThere) {
        lives.add(i);
        up(people[i][1]);
      }
  }
  return { places, born, lives, rows, answer: bornThere.filter((i) => inside(people[i][1], EUROPE)) };
}
