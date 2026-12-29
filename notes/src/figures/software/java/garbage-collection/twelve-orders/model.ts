// A marker and a program working on three objects. A and B are roots that the
// marker has reached and will read once each; B.f holds the only reference to
// C. The program copies that reference to A.f and then clears B.f.

export type Barrier = "none" | "insertion" | "deletion";
export type Color = "white" | "grey" | "black";
export const EVENTS = ["scan A", "scan B", "A.f = C", "B.f = null"] as const;
export type Event = (typeof EVENTS)[number];

export interface Frame {
  color: Record<"A" | "B" | "C", Color>;
  /** Which of the two fields refer to C. */
  toC: { A: boolean; B: boolean };
}

/** Every order of the four events that keeps the program's two in sequence. */
export const ORDERS: Event[][] = (function permute(left: Event[]): Event[][] {
  return left.length === 0 ? [[]] : left.flatMap((e) => permute(left.filter((x) => x !== e)).map((rest) => [e, ...rest]));
})([...EVENTS]).filter((o) => o.indexOf("A.f = C") < o.indexOf("B.f = null"));

export const START: Frame = { color: { A: "grey", B: "grey", C: "white" }, toC: { A: false, B: true } };

function step(s: Frame, event: Event, barrier: Barrier): Frame {
  const color = { ...s.color };
  const toC = { ...s.toC };
  const reach = () => {
    if (color.C === "white") color.C = "grey";
  };
  if (event === "scan A" || event === "scan B") {
    const x = event === "scan A" ? "A" : "B";
    if (toC[x]) reach();
    color[x] = "black";
  } else if (event === "A.f = C") {
    if (barrier === "insertion") reach();
    toC.A = true;
  } else {
    if (barrier === "deletion" && toC.B) reach();
    toC.B = false;
  }
  return { color, toC };
}

/** The heap at the start and after each event. */
export function film(order: readonly Event[], barrier: Barrier): Frame[] {
  const frames = [START];
  for (const e of order) frames.push(step(frames.at(-1)!, e, barrier));
  return frames;
}

/** Index of the event that turned C grey, or -1: C is then freed while A.f refers to it. */
export function foundAt(order: readonly Event[], barrier: Barrier): number {
  const first = film(order, barrier).findIndex((s) => s.color.C !== "white");
  return first < 0 ? -1 : first - 1;
}
