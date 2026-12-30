// What each loop and its stream returned in Java (pairs.json), by input.
import results from "../../../../../../content/software/java/lambdas-and-streams-experiments/pairs.json" with { type: "json" };

export type Input = keyof typeof results;
export type Pair = keyof (typeof results)["three"];

export const PAIRS: [Pair, string][] = [["all", "All match"], ["any", "Any match"], ["sum", "Sum"], ["filter", "Filter"], ["map", "Map"], ["group", "Group"]];

export const INPUTS: [Input, string, string][] = [
  ["three", "Three users", "amy and cy are admins in eng, bo works in ops, and they have 12 logins in total."],
  ["none", "Empty list", "The list of users is empty."],
  ["norole", "Null role", "The same three, but cy’s role is null."],
  ["huge", "Many logins", "The same three, with 3,000,000,000 logins in total."],
  ["add", "Add to the result", "The same three. Then dee is added to the returned list, or to eng’s list in the map."],
];

export function output(input: Input, pair: Pair): { loop: string; stream: string; differs: boolean } {
  const [loop, stream] = results[input][pair];
  return { loop, stream, differs: loop !== stream };
}
export const shown = (s: string): string => s || "nothing to add to";
