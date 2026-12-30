// Two circles of equal reach. Whoever is inside A's can hear A; whoever is
// inside B's can be heard at B, and so can ruin what B is receiving from A.

export const W = 400;
export const H = 270;
export const R = 118;

export interface P {
  x: number;
  y: number;
}
export type Name = "A" | "B" | "C";
export type Plan = Record<Name, P>;

export const START: Plan = { A: { x: 152, y: 135 }, B: { x: 247, y: 135 }, C: { x: 320, y: 190 } };

/** C somewhere else, for the phrases in the text. */
export const SPOTS: Record<string, Plan> = {
  hidden: START,
  heard: { ...START, C: { x: 200, y: 200 } },
  exposed: { ...START, C: { x: 88, y: 190 } },
  far: { ...START, C: { x: 386, y: 24 } },
  near: { ...START, A: { x: 199.5, y: 135 }, B: { x: 247, y: 135 } },
};

export const dist = (a: P, b: P): number => Math.hypot(a.x - b.x, a.y - b.y);

export type Case = "hidden" | "heard" | "exposed" | "far" | "cut";

/** What C's listening is worth where it stands. "cut": A doesn't even reach B. */
export function judge({ A, B, C }: Plan): Case {
  if (dist(A, B) > R) return "cut";
  const hears = dist(A, C) <= R;
  const reaches = dist(B, C) <= R;
  return hears ? (reaches ? "heard" : "exposed") : reaches ? "hidden" : "far";
}

/** Share of the area around B in which A can't be heard. */
export function hiddenShare(d: number): number {
  const k = Math.min(1, d / (2 * R));
  return 1 - (2 / Math.PI) * (Math.acos(k) - k * Math.sqrt(1 - k * k));
}

const PAD = 14;
const inside = (p: P): P => ({ x: Math.min(W - PAD, Math.max(PAD, p.x)), y: Math.min(H - PAD, Math.max(PAD, p.y)) });

/** Moves one station, inside the drawing and never on top of another. */
export function move(plan: Plan, name: Name, to: P): Plan {
  const p = inside(to);
  for (const other of ["A", "B", "C"] as Name[]) if (other !== name && dist(p, plan[other]) < 24) return plan;
  return { ...plan, [name]: p };
}
