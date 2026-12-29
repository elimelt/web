// The five programs as the page prints them (the test compares the text with
// five_programs.py, line by line) and the same loops here, to count again.

export interface Program {
  name: string;
  code: string;
  /** Calls to step() on an input of size n. */
  count: (n: number) => number;
  /** The guess that is right. */
  right: GuessId;
  /** Why, in a line. */
  why: string;
}

export type GuessId = "one" | "two" | "more" | "four" | "thousand";
export interface Guess {
  id: GuessId;
  label: string;
  /** What the count would be at 2n, over the count at n. */
  factor: (atN: number) => number;
}

export const GUESSES: Guess[] = [
  { id: "one", label: "+1 step", factor: (t) => (t + 1) / t },
  { id: "two", label: "×2", factor: () => 2 },
  { id: "more", label: "a bit over ×2", factor: () => 2.2 },
  { id: "four", label: "×4", factor: () => 4 },
  { id: "thousand", label: "about ×1,000", factor: () => 1000 },
];

export const PROGRAMS: Program[] = [
  {
    name: "halve",
    code: `def halve(n):
    while n > 1:
        n = n // 2
        step()`,
    count(n) {
      let steps = 0;
      while (n > 1) {
        n = Math.floor(n / 2);
        steps++;
      }
      return steps;
    },
    right: "one",
    why: "Twice the input is one more halving.",
  },
  {
    name: "pairs",
    code: `def pairs(n):
    for i in range(n):
        for j in range(i):
            step()`,
    count(n) {
      let steps = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) steps++;
      return steps;
    },
    right: "four",
    why: "Twice as many rounds, on average twice as long.",
  },
  {
    name: "grow",
    code: `def grow(n):
    size = 1
    while size <= n:
        for j in range(size):
            step()
        size = size * 2`,
    count(n) {
      let steps = 0;
      for (let size = 1; size <= n; size *= 2) for (let j = 0; j < size; j++) steps++;
      return steps;
    },
    right: "two",
    why: "One more round, one step longer than all the earlier ones together.",
  },
  {
    name: "strides",
    code: `def strides(n):
    for i in range(1, n + 1):
        for j in range(0, n, i):
            step()`,
    count(n) {
      let steps = 0;
      for (let i = 1; i <= n; i++) for (let j = 0; j < n; j += i) steps++;
      return steps;
    },
    right: "more",
    why: "The old rounds get about twice as long, and the new ones take a step or two each.",
  },
  {
    name: "calls",
    code: `def calls(n):
    step()
    if n > 0:
        calls(n - 1)
        calls(n - 1)`,
    count(n) {
      return n > 0 ? 1 + this.count(n - 1) + this.count(n - 1) : 1;
    },
    right: "thousand",
    why: "Ten more levels, and each doubles the calls.",
  },
];

/** The size each program starts from. */
export const sizeOf = (p: Program): number => (p.name === "calls" ? 10 : 1024);

/** One bar is one run at size n. Past this many of them, a bar leaves the figure. */
export const ROOM = 4.4;

/** A bar's length in percent of the room, for a count that is `factor` times the count at n. */
export const length = (factor: number): number => Math.min(100, (factor / ROOM) * 100);

/** The guess whose count at 2n comes nearest to the real one, as a check on `right`. */
export function nearest(atN: number, at2n: number): GuessId {
  const off = (g: Guess) => Math.abs(Math.log(g.factor(atN) / (at2n / atN)));
  return GUESSES.reduce((a, b) => (off(b) < off(a) ? b : a)).id;
}
