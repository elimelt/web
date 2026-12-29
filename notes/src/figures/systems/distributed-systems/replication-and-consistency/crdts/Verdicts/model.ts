// One item on a shared list, added and removed on two phones that hear from
// each other only at the joins the reader leaves open. Four rules read the same events.
export const PHONES = ["Ana", "Ben"] as const;
export type Phone = (typeof PHONES)[number];
export type Act = "add" | "remove" | null;
export const HOURS = 3;
export interface State {
  acts: Record<Phone, Act[]>;
  /** Whether the phones swap everything after hour i. After the last hour they always do. */
  heard: boolean[];
  /** Ben's clock runs two hours behind. */
  slow: boolean;
}
export const START: State = { acts: { Ana: ["add", "remove", null], Ben: [null, "add", null] }, heard: [true, false], slow: false };

export interface Event {
  id: string;
  who: Phone;
  hour: number;
  act: "add" | "remove";
  /** What the phone's clock said, in minutes after midnight. */
  stamp: number;
  /** Ids of the events this phone had heard of. */
  seen: Set<string>;
}

export function events(s: State): Event[] {
  const knows: Record<Phone, Set<string>> = { Ana: new Set(), Ben: new Set() };
  const out: Event[] = [];
  for (let h = 0; h < HOURS; h++) {
    for (const who of PHONES) {
      const act = s.acts[who][h];
      if (!act) continue;
      const id = `${who}${h}`;
      // Ana acts on the hour, Ben at half past.
      const stamp = (9 + h) * 60 + (who === "Ben" ? 30 - (s.slow ? 120 : 0) : 0);
      out.push({ id, who, hour: h, act, stamp, seen: new Set(knows[who]) });
      knows[who].add(id);
    }
    if (s.heard[h]) knows.Ana = knows.Ben = new Set([...knows.Ana, ...knows.Ben]);
    knows.Ana = new Set(knows.Ana);
    knows.Ben = new Set(knows.Ben);
  }
  return out;
}

export type RuleId = "add" | "remove" | "last" | "final";
export const RULES: RuleId[] = ["add", "remove", "last", "final"];

/** Adds that no remove had seen: what the add-wins rule goes by. */
export const standing = (es: Event[]) => es.filter((a) => a.act === "add" && !es.some((r) => r.act === "remove" && r.seen.has(a.id)));

export function onList(rule: RuleId, es: Event[]): boolean {
  const adds = es.filter((e) => e.act === "add");
  const removes = es.filter((e) => e.act === "remove");
  if (rule === "add") return standing(es).length > 0;
  if (rule === "remove") return adds.some((a) => removes.every((r) => a.seen.has(r.id)));
  if (rule === "last") return adds.some((a) => removes.every((r) => r.stamp < a.stamp));
  return adds.length > 0 && removes.length === 0;
}
export const clock = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
