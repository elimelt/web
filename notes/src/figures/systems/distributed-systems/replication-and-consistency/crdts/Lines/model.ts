// Two people add three lines each above the same line of a list, while apart.
// Each ends up with the same copy whichever way they typed it, from the heading
// down or from the last line up. What the merge makes of it depends on that.
import { Copy, PHONES, merge, type Phone, type Rule, type Step } from "../Editors/model.ts";

export type Way = "up" | "down";
export type NameRule = Exclude<Rule, "positions">;
export interface State {
  rule: NameRule;
  way: Record<Phone, Way>;
}
export const START: State = { rule: "left", way: { Iris: "up", Omar: "up" } };
export const BLOCK: Record<Phone, string[]> = { Iris: ["Sleep:", "mats", "tent"], Omar: ["Cook:", "mugs", "stove"] };
export const BELOW = "water";

/** The keystrokes that put the three lines above the first, top down or bottom up. */
export function keys(lines: string[], way: Way): Step[] {
  let at = 0;
  const out: Step[] = [];
  for (const line of way === "down" ? lines : [...lines].reverse()) {
    if (way === "up") at = 0;
    for (const ch of `${line}\n`) out.push({ ins: at++, ch });
  }
  return out;
}

export interface Row {
  text: string;
  who: string;
  /** The row its first character hangs on, or -1 for the start of the list. */
  on: number;
}
export function rows(copy: Copy): Row[] {
  const cells = copy.cells();
  const rowOf = new Map<string, number>([["", -1]]);
  const out: Row[] = [];
  let fresh = true;
  for (const c of cells) {
    if (fresh) out.push({ text: "", who: c.who, on: -1 });
    rowOf.set(c.id, out.length - 1);
    if (c.ch !== "\n") out[out.length - 1].text += c.ch;
    fresh = c.ch === "\n";
  }
  fresh = true;
  let r = 0;
  for (const c of cells) {
    if (fresh) out[r].on = rowOf.get(c.parent)!;
    if ((fresh = c.ch === "\n")) r++;
  }
  return out;
}

export function run(s: State): Row[] {
  const steps = Object.fromEntries(PHONES.map((p) => [p, keys(BLOCK[p], s.way[p])])) as Record<Phone, Step[]>;
  return rows(merge(s.rule, `${BELOW}\n`, steps).Iris);
}
/** True if each person's three lines are still together. */
export const whole = (list: Row[]): boolean => PHONES.every((p) => {
  const at = list.flatMap((r, i) => (r.who === p ? [i] : []));
  return at[at.length - 1] - at[0] === at.length - 1;
});
