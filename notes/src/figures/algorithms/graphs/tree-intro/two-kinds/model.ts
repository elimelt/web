// Lines drawn one after another between six dots. Each is a joiner (its ends
// were in different pieces) or a closer (they were already connected).

export const DOTS = "abcdef";

/** A line is its two dots in alphabetical order, such as "ab". */
export type Line = string;

/** A triangle with a tail, and a pair on its own: one loop, two pieces. */
export const START: Line[] = ["ab", "bc", "ac", "cd", "ef"];
export const BUDGET = 5;

export interface Step {
  line: Line;
  joins: boolean;
  /** Counts once this line is there. */
  pieces: number;
  closers: number;
}

export const lineOf = (u: string, v: string): Line => (u < v ? u + v : v + u);

export function ledger(lines: Line[], dots = DOTS): Step[] {
  const piece = new Map([...dots].map((d) => [d, d]));
  let pieces = dots.length;
  let closers = 0;
  return lines.map((line) => {
    const [from, to] = [...line].map((d) => piece.get(d)!);
    const joins = from !== to;
    if (joins) {
      for (const [d, p] of piece) if (p === from) piece.set(d, to);
      pieces -= 1;
    } else {
      closers += 1;
    }
    return { line, joins, pieces, closers };
  });
}

export const totals = (lines: Line[], dots = DOTS): { pieces: number; closers: number } => ledger(lines, dots).at(-1) ?? { pieces: dots.length, closers: 0 };

/** Draws the line, or removes it if it is there. */
export const toggle = (lines: Line[], line: Line): Line[] => (lines.includes(line) ? lines.filter((l) => l !== line) : [...lines, line]);

/** Reads a state from the text: "ab bc ac", in the order to draw them. */
export function parse(state: string): Line[] {
  const lines = state.split(/\s+/).filter((w) => w.length === 2 && w[0] !== w[1] && [...w].every((d) => DOTS.includes(d)));
  return [...new Set(lines.map((w) => lineOf(w[0], w[1])))];
}

export function neighbours(lines: Line[], dot: string): string[] {
  return lines.filter((l) => l.includes(dot)).map((l) => l.replace(dot, "")).sort();
}
