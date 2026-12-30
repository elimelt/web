// Two servers restart. Each has three events, going down, being patched and
// coming back up, and up to three messages say who waits for whom. A state is
// how many events each has behind it; an order of events is a path through the
// states that takes one step at a time.

export const SIZE = 3;
export interface Wait { id: "back" | "bothA" | "bothB"; words: string; /** The sender: server (0 A, 1 B) and event. */ from: [number, number]; to: [number, number] }
export const WAITS: Wait[] = [
  { id: "back", words: "B goes down only after a message that A is back up", from: [0, 3], to: [1, 1] },
  { id: "bothB", words: "B comes back only after a message that A is down", from: [0, 1], to: [1, 3] },
  { id: "bothA", words: "A comes back only after a message that B is down", from: [1, 1], to: [0, 3] },
];
export type State = [number, number];
export type Rules = Wait["id"][];

/** No message has been acted on before it was sent. */
export const allowed = (s: State, rules: Rules): boolean => WAITS.every((w) => !rules.includes(w.id) || s[w.to[0]] < w.to[1] || s[w.from[0]] >= w.from[1]);
export const isDown = (k: number): boolean => k === 1 || k === 2;
export const bothDown = (s: State): boolean => isDown(s[0]) && isDown(s[1]);

/** Paths from `from` to `to` through states that pass. */
export function paths(from: State, to: State, pass: (s: State) => boolean): number {
  if (from[0] > to[0] || from[1] > to[1] || !pass(from)) return 0;
  if (from[0] === to[0] && from[1] === to[1]) return 1;
  return paths([from[0] + 1, from[1]], to, pass) + paths([from[0], from[1] + 1], to, pass);
}

const START: State = [0, 0];
const END: State = [SIZE, SIZE];

/** Whether the servers can get here from the start. */
export const reachable = (s: State, rules: Rules): boolean => paths(START, s, (x) => allowed(x, rules)) > 0;

export interface Verdict { states: number; runs: number; through: number; word: "never" | "possible" | "certain" | "stuck" }
export function verdict(rules: Rules): Verdict {
  const ok = (s: State) => allowed(s, rules);
  let states = 0;
  for (let a = 0; a <= SIZE; a++) for (let b = 0; b <= SIZE; b++) states += Number(reachable([a, b], rules));
  const runs = paths(START, END, ok);
  const through = runs - paths(START, END, (s) => ok(s) && !bothDown(s));
  return { states, runs, through, word: !runs ? "stuck" : !through ? "never" : through === runs ? "certain" : "possible" };
}

/**
 * One order of events through `via`, or none. Of several it takes the one
 * with the fewest states in which both are down, and then the one in which A
 * goes first.
 */
export function route(rules: Rules, via: State = START): State[] | null {
  const ok = (s: State) => allowed(s, rules);
  let best: State[] | null = null;
  let least = Infinity;
  const walk = (s: State, seen: State[], cost: number) => {
    if (s[0] > SIZE || s[1] > SIZE || !ok(s)) return;
    const c = cost + Number(bothDown(s));
    const path: State[] = [...seen, s];
    if (s[0] === SIZE && s[1] === SIZE) {
      if (c < least && path.some((x) => x[0] === via[0] && x[1] === via[1])) [best, least] = [path, c];
      return;
    }
    walk([s[0] + 1, s[1]], path, c);
    walk([s[0], s[1] + 1], path, c);
  };
  walk(START, [], 0);
  return best;
}
