// Two senders that share a link of 100 and both hear about every loss
// (Chiu and Jain, 1989). While there is room both raise their rate by the same
// rule. Once they send more than 100 together, both lower it by the same rule.

export type Up = "add" | "multiply";
export type Down = "subtract" | "halve";
export type Point = [number, number];

export const LINK = 100;
export const LOSSES = 12;
const STEP = 2;
const GROW = 1.05;
const LESS = 20;
const LEAST = 1;

export interface Walk {
  /** Corners of the path: the start, then the top and the bottom of every round. */
  path: Point[];
  end: Point;
  /** Mean of both rates over the last round, from just after one loss to the next. */
  mean: Point;
}

export function walk(start: Point, up: Up, down: Down, losses = LOSSES): Walk {
  let [a, b] = start;
  const path: Point[] = [[a, b]];
  let mean: Point = [a, b];
  for (let k = 0; k < losses; k++) {
    const round: Point[] = [[a, b]];
    while (a + b <= LINK) {
      [a, b] = up === "add" ? [a + STEP, b + STEP] : [a * GROW, b * GROW];
      round.push([a, b]);
      if (up === "multiply") path.push([a, b]);
    }
    mean = [0, 1].map((i) => round.reduce((n, p) => n + p[i], 0) / round.length) as Point;
    path.push([a, b]);
    const less = (v: number) => Math.max(LEAST, down === "halve" ? v / 2 : v - LESS);
    [a, b] = [less(a), less(b)];
    path.push([a, b]);
  }
  return { path, end: [a, b], mean };
}

/** The bigger share of what the two send together, in percent. */
export const bigger = ([a, b]: Point): number => (Math.max(a, b) / (a + b)) * 100;
