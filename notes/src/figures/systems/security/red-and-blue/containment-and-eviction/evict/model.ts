// A made-up response, hour by hour. The rules, all of them invented for this note:
//  - A search ("L") finds one more means of access.
//  - A containment ("C") ends all access found so far. If any is left, the
//    intruder uses it to gain one more, which has not been found yet.
//  - Harm is done in every hour in which the intruder has access, except in the
//    hours for which a containment has stopped it.
// The reader can change two rules, because the result depends on them:
//  - grow: while present, the intruder also gains one means of access every so many hours, or never.
//  - pause: for how many hours a containment stops the harm.
// What is done in an hour takes effect at the end of that hour.

export type Act = "L" | "C";
export const HOURS = 12;
export const GROW = [0, 3, 1]; // 0: never
export const PAUSE = [3, 0];

export const FIRST = ["a program on a laptop", "a password", "a session", "a service's key"];

/** One thing in one hour, as it is while the hour lasts and what the hour's end does to it. */
export interface Hold {
  id: number;
  known: boolean;
  found: boolean; // this hour's search finds it
  cut: boolean; // this hour's containment ends it
}
export interface Hour {
  act: Act;
  holds: Hold[]; // empty: the intruder is out
  harm: boolean;
}
export interface Rules { hidden: number; grow: number; pause: number; hours: number }
export const RULES: Rules = { hidden: FIRST.length - 1, grow: 0, pause: 3, hours: HOURS };

export function run(plan: Act[], rules: Rules = RULES): Hour[] {
  let live = Array.from({ length: 1 + rules.hidden }, (_, id) => ({ id, known: id === 0 }));
  let next = live.length;
  let quiet = 0; // hours before the harm starts again
  const out: Hour[] = [];
  for (let h = 0; h < rules.hours; h++) {
    const act = plan[h] ?? "L";
    const find = act === "L" ? live.find((x) => !x.known)?.id : undefined;
    const cuts = act === "C" ? live.filter((x) => x.known).length : 0;
    out.push({
      act,
      holds: live.map((x) => ({ ...x, found: x.id === find, cut: act === "C" && x.known })),
      harm: live.length > 0 && quiet === 0,
    });
    if (quiet > 0) quiet--;
    if (act === "L") live = live.map((x) => (x.id === find ? { ...x, known: true } : x));
    else if (cuts > 0) {
      live = live.filter((x) => !x.known);
      if (live.length > 0) live.push({ id: next++, known: false });
      quiet = rules.pause;
    }
    if (rules.grow && (h + 1) % rules.grow === 0 && live.length > 0) live.push({ id: next++, known: false });
  }
  return out;
}

export interface Sum {
  /** The hour at whose end they were out, or null. */
  out: number | null;
  left: number; // things they still hold at the end
  harm: number; // hours in which harm was done
}

export function sum(plan: Act[], rules: Rules = RULES): Sum {
  const hours = run([...plan, "L"], { ...rules, hours: rules.hours + 1 });
  const after = hours.pop()!;
  return {
    out: after.holds.length === 0 ? hours.filter((h) => h.holds.length > 0).length : null,
    left: after.holds.length,
    harm: hours.filter((h) => h.harm).length,
  };
}

export interface State { plan: Act[]; grow: number; pause: number }
export const rulesOf = ({ grow, pause }: State): Rules => ({ ...RULES, grow, pause });

/** "CLL/3/0": the plan, then grow and pause. What isn't given is a search, never and three hours. */
export function parse(text: string): State | null {
  const m = /^([LC]{1,12})(?:\/(\d)\/(\d))?$/.exec(text);
  if (!m) return null;
  const [grow, pause] = m[2] ? [Number(m[2]), Number(m[3])] : [RULES.grow, RULES.pause];
  if (!GROW.includes(grow) || !PAUSE.includes(pause)) return null;
  return { plan: m[1].padEnd(HOURS, "L").split("") as Act[], grow, pause };
}

export const start: State = parse("CLCLCLCLCLCL")!;
