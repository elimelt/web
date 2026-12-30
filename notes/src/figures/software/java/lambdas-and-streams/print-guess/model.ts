// The guess at Laziness.java's printout: the lines on offer, what the program
// prints, and what a guess says about how the reader thinks a chain runs.

/** Every line the two lambdas could print, and the two that main prints. Shuffled. */
export const LINES = ["map bo", "filter amy", "BO", "filter dee", "map cy", "built", "filter cy", "filter bo"];
export const PRINTED = ["built", "filter dee", "filter bo", "map bo", "BO"];

export function toggle(guess: string[], line: string): string[] {
  return guess.includes(line) ? guess.filter((l) => l !== line) : [...guess, line];
}

export function verdict(guess: string[]): string {
  const at = (l: string) => guess.indexOf(l);
  const has = (l: string) => at(l) >= 0;
  if (!guess.length) return "That is the whole printout. Put your own order beside it and run it again.";
  if (guess.join() === PRINTED.join()) return "Line for line. Three of the eight are never printed.";
  const batch = ["filter amy", "filter cy"].some((l) => has(l) && has("map bo") && at(l) < at("map bo"));
  if (batch) return "That is closer to two loops, one filtering the whole list before the next maps what is left.";
  if (["filter amy", "filter cy", "map cy"].some(has)) return "Each name does go down the chain by itself, but look where the program stops reading.";
  if (has("built") && at("built") > 0) return "Look at the first line. Neither lambda has run by then.";
  if (!has("filter dee")) return "dee fails the test, but the filter has to run to find that out.";
  if (guess.length < PRINTED.length) return "Those lines are printed, and some others.";
  return "The right five lines, in another order.";
}

export type Mark = "right" | "moved" | "never";

/** Which guessed lines are printed in this order, which in another place, which not at all. */
export function marks(guess: string[]): Mark[] {
  // The longest run of lines that keeps the order of the printout.
  let kept: string[] = [];
  for (let bits = 0; bits < 1 << PRINTED.length; bits++) {
    const some = PRINTED.filter((_, i) => bits & (1 << i));
    const at = some.map((l) => guess.indexOf(l));
    if (some.length > kept.length && at.every((n, i) => n >= 0 && (!i || n > at[i - 1]))) kept = some;
  }
  return guess.map((l) => (kept.includes(l) ? "right" : PRINTED.includes(l) ? "moved" : "never"));
}
