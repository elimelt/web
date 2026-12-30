// Half a year of copies of a toy shop. A copy is made at the end of every day and removed by a retention
// rule based on its age. An intruder enters on one day, is detected today, and just before that deletes
// every copy that an administrator's rights can delete. The model gives the copies that are left and
// those that were made before the entry.

export const TODAY = "2026-12-16";
export const WEEKS = 26;

export const KEEPS = ["nights", "weeks", "months"] as const;
export const GUARDS = ["none", "lock30", "safe", "lock"] as const;
export type Keep = (typeof KEEPS)[number];
export type Guard = (typeof GUARDS)[number];
export interface State {
  /** Dwell time: days between the intruder's entry and today. 0: detected on the day of entry. */
  stay: number;
  keep: Keep;
  guard: Guard;
}
export const start: State = { stay: 57, keep: "months", guard: "lock30" };

const DAY = 86_400_000;
/** The date `age` days before today. */
export const date = (age: number): Date => new Date(Date.parse(TODAY) - age * DAY);
const sunday = (age: number) => date(age).getUTCDay() === 0;
const firstOfMonth = (age: number) => sunday(age) && date(age).getUTCDate() <= 7;
/** Days back to the Monday in the calendar's first column. */
export const OLDEST = (WEEKS - 1) * 7 + ((date(0).getUTCDay() + 6) % 7);

/** Limits of age in days: every day, the Sundays, the first Sunday of each month. */
export const LIMIT = { nights: 14, weeks: 56, months: 182 } as const;

export function kept(age: number, keep: Keep): boolean {
  if (age < 1) return false;
  if (age <= LIMIT.nights) return true;
  if (keep === "nights") return false;
  if (sunday(age) && age <= LIMIT.weeks) return true;
  return keep === "months" && firstOfMonth(age) && age <= LIMIT.months;
}

/** Can somebody with an administrator's rights delete this copy today? */
export function deletable(age: number, guard: Guard): boolean {
  if (guard === "none") return true;
  if (guard === "lock30") return age > 30;
  if (guard === "safe") return !sunday(age);
  return false;
}

export interface Copy {
  age: number;
  gone: boolean;
  /** Made before the day of entry. The copy from the evening of that day does not count as clean. */
  clean: boolean;
}
export interface Outcome {
  copies: Copy[];
  left: number;
  /** Age of the newest copy that is still there and was made before the entry. */
  last?: number;
  /** Age of the newest copy that is still there, clean or not. */
  newest?: number;
  /** Copies still there and newer than the last clean one. */
  later: number;
}

export function run(s: State): Outcome {
  const copies: Copy[] = [];
  for (let age = 1; age <= OLDEST; age++) if (kept(age, s.keep)) copies.push({ age, gone: deletable(age, s.guard), clean: age > s.stay });
  const there = copies.filter((c) => !c.gone);
  const last = there.find((c) => c.clean)?.age;
  return { copies, left: there.length, last, newest: there[0]?.age, later: there.filter((c) => !c.clean).length };
}

export const words = (age: number): string => date(age).toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(",", "");
export const short = (age: number): string => date(age).toLocaleDateString("en-US", { day: "numeric", month: "long", timeZone: "UTC" });
const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);

export function says(s: State): { head: string; tail: string; ok: boolean } {
  const o = run(s);
  const all = o.copies.length;
  if (!o.left) return { ok: false, head: "No copy is left.", tail: `The intruder’s account could delete all ${all}.` };
  if (o.last === undefined) {
    const lost = o.copies.some((c) => c.gone && c.clean);
    const why = lost ? "The intruder deleted the older ones." : "The retention rule had already removed all older ones.";
    const still = o.left === all ? `All ${all}` : `${o.left} of the ${all}`;
    return { ok: false, head: "No clean copy is left.", tail: `${still} copies remain, all made after the intruder’s entry. ${why}` };
  }
  const head = `Newest clean copy: ${words(o.last)}, ${days(o.last)} old.`;
  if (!o.later) return { ok: true, head, tail: "Changes made after it are lost." };
  const until = o.newest === 1 ? "yesterday" : words(o.newest!);
  return { ok: true, head, tail: `Programs and settings are restored from that day. Orders up to ${until} can be recovered, after checking, from the ${o.later === 1 ? "one later copy" : `${o.later} later copies`}.` };
}

/** "57/months/lock30" */
export function parse(text: string): State | undefined {
  const [stay, keep, guard] = text.split("/");
  const n = Number(stay);
  if (!Number.isInteger(n) || n < 0 || n >= OLDEST || !KEEPS.includes(keep as Keep) || !GUARDS.includes(guard as Guard)) return undefined;
  return { stay: n, keep: keep as Keep, guard: guard as Guard };
}
