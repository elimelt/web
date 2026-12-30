// A made-up response, hour by hour. The rules, all of them invented for this note:
//  - A look finds one more thing that the intruder holds.
//  - A cut ends everything found so far. If anything is left, the intruder uses
//    it to take one new thing, which nobody has found yet.
//  - An intruder who copies files gets 10 GB in every hour in which they hold
//    something. One who wrecks machines gets 5 of 60 an hour, from one place:
//    a cut stops the wrecking, and it takes them three hours to start again.
// What is done in an hour takes effect at the end of that hour.

export type Act = "L" | "C";
export const HOURS = 12;
export const GB = 10;
export const WRECK = 5;
export const MACHINES = 60;
export const PAUSE = 3;

export const FIRST = ["a program on a laptop", "a password", "a session", "a service's key"];
export const NEW = ["a new session", "a new account", "a new key"];
export const nameOf = (id: number): string => (id < FIRST.length ? FIRST[id] : NEW[(id - FIRST.length) % NEW.length]);

/** One thing in one hour, as it is while the hour lasts and what the hour's end does to it. */
export interface Hold {
  id: number;
  known: boolean;
  found: boolean; // this hour's look finds it
  cut: boolean; // this hour's cut ends it
}
export interface Hour {
  act: Act;
  holds: Hold[]; // empty: the intruder is out
  copying: boolean;
  wrecking: boolean;
}
export interface Rules { hidden: number; pause: number; hours: number }
export const RULES: Rules = { hidden: FIRST.length - 1, pause: PAUSE, hours: HOURS };

export function run(plan: Act[], rules: Rules = RULES): Hour[] {
  let live = Array.from({ length: 1 + rules.hidden }, (_, id) => ({ id, known: id === 0 }));
  let next = live.length;
  let quiet = 0; // hours before wrecking can start again
  const out: Hour[] = [];
  for (let h = 0; h < rules.hours; h++) {
    const act = plan[h] ?? "L";
    const find = act === "L" ? live.find((x) => !x.known)?.id : undefined;
    const cuts = act === "C" ? live.filter((x) => x.known).length : 0;
    out.push({
      act,
      holds: live.map((x) => ({ ...x, found: x.id === find, cut: act === "C" && x.known })),
      copying: live.length > 0,
      wrecking: live.length > 0 && quiet === 0,
    });
    if (quiet > 0) quiet--;
    if (act === "L") live = live.map((x) => (x.id === find ? { ...x, known: true } : x));
    else if (cuts > 0) {
      live = live.filter((x) => !x.known);
      if (live.length > 0) live.push({ id: next++, known: false });
      quiet = rules.pause;
    }
  }
  return out;
}

export interface Sum {
  /** The hour at whose end they were out, or null. */
  out: number | null;
  left: number; // things they still hold at the end
  gb: number;
  machines: number;
}

export function sum(plan: Act[], rules: Rules = RULES): Sum {
  const hours = run([...plan, "L"], { ...rules, hours: rules.hours + 1 });
  const after = hours.pop()!;
  const inside = hours.filter((h) => h.copying).length;
  return {
    out: after.holds.length === 0 ? inside : null,
    left: after.holds.length,
    gb: GB * inside,
    machines: Math.min(MACHINES, WRECK * hours.filter((h) => h.wrecking).length),
  };
}

/** "CLL" and so on; what isn't said is a look. */
export function parse(text: string): Act[] | null {
  if (!/^[LC]{1,12}$/.test(text)) return null;
  return text.padEnd(HOURS, "L").split("") as Act[];
}

export const start: Act[] = parse("CLCLCLCLCLCL")!;
