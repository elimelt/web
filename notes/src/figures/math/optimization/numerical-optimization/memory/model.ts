// Gradient descent with a memory, in one direction of curvature h: the velocity
// keeps a share of itself and takes on the new push, and the error moves by it.

export const CURVATURES = [1, 100];
export const GOAL = 1e-6;

export interface State { size: number; keep: number }
export const OPENING: State = { size: 0.033, keep: 0.67 };
/** The best single step to repeat without a memory. */
export const PLAIN: State = { size: 2 / 101, keep: 0 };

/** The sliders' stops: steps in thousandths, memory in hundredths. */
export const SIZES = { from: 5, to: 40 }, KEEPS = { from: 0, to: 95 };

/** The error after 0, 1, 2 … steps, from 1 and at rest. */
export function errors({ size, keep }: State, h: number, steps: number): number[] {
  const out = [1];
  for (let x = 1, v = 0, k = 0; k < steps; k++) {
    v = keep * v - size * h * x;
    x += v;
    out.push(x);
  }
  return out;
}

/** Steps until the distance to the lowest point is a millionth of what it was;
    otherwise whether it grew without end or stayed in reach. */
export function stepsNeeded(s: State): number | "grows" | "never" {
  const x = CURVATURES.map(() => 1), v = CURVATURES.map(() => 0);
  for (let k = 1; k <= 5000; k++) {
    CURVATURES.forEach((h, i) => {
      v[i] = s.keep * v[i] - s.size * h * x[i];
      x[i] += v[i];
    });
    const far = Math.hypot(...x) / Math.sqrt(x.length);
    if (far <= GOAL) return k;
    if (far > 1e6) return "grows";
  }
  return "never";
}

/** "0.033,0.67": the step size, then the memory. */
export function parse(text: string): State {
  const [size, keep] = text.split(",").map(Number);
  return { size, keep };
}
