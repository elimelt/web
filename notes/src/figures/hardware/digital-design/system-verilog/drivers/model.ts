// What a net reads when two parts drive it.

export type Level = "0" | "1" | "x" | "z";

export const resolve = (a: Level, b: Level): Level => (a === "z" ? b : b === "z" || a === b ? a : "x");

export const CASES: { a: Level; b: Level; why: string }[] = [
  { a: "1", b: "1", why: "They agree." },
  { a: "1", b: "0", why: "A short. The simulator can't tell who wins." },
  { a: "z", b: "1", why: "One has let go." },
  { a: "z", b: "z", why: "Nobody is driving." },
];
