// The multiplexer with its else and without it, on the same three inputs.

export type Bit = 0 | 1;
export type Input = "SEL" | "I" | "J";
export type Inputs = Record<Input, Bit>;

export interface State {
  in: Inputs;
  whole: Bit; // V with the else
  lost: Bit; // V without it
  seen: Record<string, Bit[]>; // inputs -> values the second V has had there
}

export const keyOf = (x: Inputs): string => `${x.SEL}${x.I}${x.J}`;

/** Without an else, nothing is assigned while SEL is 0, and V keeps its value. */
export function settle(x: Inputs, before?: State): State {
  const lost = x.SEL ? x.I : (before?.lost ?? 0);
  const key = keyOf(x);
  const seen = { ...before?.seen };
  seen[key] = [...new Set([...(seen[key] ?? []), lost])].sort();
  return { in: x, whole: x.SEL ? x.I : x.J, lost, seen };
}

export const flip = (s: State, name: Input): State => settle({ ...s.in, [name]: s.in[name] ? 0 : 1 }, s);

export const START: State = settle({ SEL: 1, I: 1, J: 0 });

/** Two ways to the same inputs, SEL 0, I 1, J 0. */
export const PATHS: Record<string, Input[]> = {
  "stays-1": ["SEL"],
  "stays-0": ["I", "SEL", "I"],
};

export const both = (s: State): boolean => s.seen[keyOf(s.in)].length === 2;
