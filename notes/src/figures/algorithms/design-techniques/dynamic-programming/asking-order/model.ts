// Nine people want one room. You say yes or no to each in some order; a yes
// also removes everybody who clashes. A leftover is the set of people who are
// still open. The figure draws every different leftover an order can meet.

export interface Request {
  id: string;
  name: string;
  /** Half hours after 9:00. */
  start: number;
  end: number;
  price: number;
}

const r = (name: string, start: number, end: number, price: number): Request => ({ id: name.toLowerCase(), name, start, end, price });

/** In the order they wrote in. The instance was searched for: this order is bad. */
export const REQUESTS: Request[] = [
  r("Ada", 11, 15, 9),
  r("Bo", 2, 6, 2),
  r("Cleo", 18, 22, 5),
  r("Dev", 15, 17, 5),
  r("Eve", 6, 11, 5),
  r("Finn", 2, 4, 1),
  r("Gia", 16, 18, 3),
  r("Hugo", 9, 12, 9),
  r("Ines", 15, 21, 5),
];

export const FROM = 2;
export const TO = 22;
/** The fewest and the most leftovers over all 9! orders (leftovers.json). */
export const FEWEST = 10;
export const MOST = 43;

export const clash = (a: Request, b: Request): boolean => a.start < b.end && b.start < a.end;

export interface Leftover {
  /** Bit i: the person asked i-th is still open. */
  open: number;
  /** The place of the next person to ask, or n when nobody is left. */
  next: number;
  /** How many ways of answering lead here. */
  ways: number;
}

/** Every different leftover, those with the same next question side by side. */
export function leftovers(order: Request[]): Leftover[] {
  const n = order.length;
  const keep = order.map((a) => order.reduce((m, b, j) => (clash(a, b) ? m : m | (1 << j)), 0));
  const layers = Array.from({ length: n + 1 }, () => new Map<number, number>());
  const add = (open: number, ways: number) => {
    const layer = layers[open ? 31 - Math.clz32(open & -open) : n];
    layer.set(open, (layer.get(open) ?? 0) + ways);
  };
  add((1 << n) - 1, 1);
  // An answer always moves the next question further down, so by the time a
  // layer is read nothing more can be added to it.
  for (let i = 0; i < n; i++) {
    for (const [open, ways] of layers[i]) {
      const rest = open & ~(1 << i);
      add(rest, ways);
      add(rest & keep[i], ways);
    }
  }
  const people = (m: number) => m.toString(2).replaceAll("0", "").length;
  return layers.flatMap((layer, next) => [...layer].map(([open, ways]) => ({ open, next, ways })).sort((a, b) => people(b.open) - people(a.open) || a.open - b.open));
}

/** Every way of answering that ends with exactly these people open, in words, shortest first. */
export function routes(order: Request[], target: number): string[] {
  const found: string[][] = [];
  const go = (open: number, said: string[]) => {
    if (open === target) found.push(said);
    if (!open) return;
    const i = 31 - Math.clz32(open & -open);
    const rest = open & ~(1 << i);
    const kept = order.reduce((m, q, j) => (clash(q, order[i]) ? m : m | (1 << j)), 0);
    go(rest & kept, [...said, `yes to ${order[i].name}`]);
    go(rest, [...said, `no to ${order[i].name}`]);
  };
  go((1 << order.length) - 1, []);
  return found.sort((a, b) => a.length - b.length).map((said) => said.join(", "));
}

/** In the best order, the five people whom a yes to Ines leaves, and three noes as well. */
export const MEET = ["ada", "hugo", "eve", "bo", "finn"];

export const SORTS: Record<string, (q: Request) => number> = {
  written: () => 0,
  price: (q) => -q.price,
  longest: (q) => q.start - q.end,
  last: (q) => -q.end,
};

export const sorted = (by: string): Request[] => [...REQUESTS].sort((a, b) => SORTS[by](a) - SORTS[by](b));

export function move<T>(list: T[], from: number, to: number): T[] {
  const out = [...list];
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

export function clock(t: number): string {
  return `${9 + Math.floor(t / 2)}:${t % 2 ? "30" : "00"}`;
}
