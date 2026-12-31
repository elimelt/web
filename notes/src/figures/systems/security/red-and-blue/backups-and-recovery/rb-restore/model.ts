// A calculator for retention and dwell time. A copy is made at the end of every day and removed by the rules of
// `restic forget --keep-within-daily 14d --keep-within-weekly 56d --keep-within-monthly 6m`: the newest copy of each
// day, ISO week and month within the duration, counted back from the latest copy. An intruder enters on one day and
// today deletes every copy that an administrator's rights can delete. The model gives the copies that are left and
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
const monthEnd = (age: number) => date(age - 1).getUTCDate() === 1;
/** Days back to the Monday in the calendar's first column. */
export const OLDEST = (WEEKS - 1) * 7 + ((date(0).getUTCDay() + 6) % 7);

/** Limits of age in days: every day, the Sundays, the last day of each month. The latest copy has age 1 (December 15), and six months before it is June 15, age 184. */
export const LIMIT = { nights: 14, weeks: 56, months: 183 } as const;

/** The last copy of a complete week or month, kept by the weekly or monthly rule. A "safe" guard keeps these offline. */
export const isLong = (age: number, keep: Keep): boolean => (keep !== "nights" && sunday(age) && age <= LIMIT.weeks) || (keep === "months" && monthEnd(age) && age <= LIMIT.months);

export function kept(age: number, keep: Keep): boolean {
  if (age < 1) return false;
  if (age <= LIMIT.nights) return true;
  return isLong(age, keep);
}

/** Can somebody with an administrator's rights delete this copy today? */
export function deletable(age: number, keep: Keep, guard: Guard): boolean {
  if (guard === "none") return true;
  if (guard === "lock30") return age > 30;
  if (guard === "safe") return !isLong(age, keep);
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
  for (let age = 1; age <= OLDEST; age++) if (kept(age, s.keep)) copies.push({ age, gone: deletable(age, s.keep, s.guard), clean: age > s.stay });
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
  return { ok: true, head, tail: `Programs and settings are restored from that day. Later data, up to ${until}, can be recovered after checking from the ${o.later === 1 ? "one later copy" : `${o.later} later copies`}.` };
}

/** "57/months/lock30" */
export function parse(text: string): State | undefined {
  const [stay, keep, guard] = text.split("/");
  const n = Number(stay);
  if (!Number.isInteger(n) || n < 0 || n >= OLDEST || !KEEPS.includes(keep as Keep) || !GUARDS.includes(guard as Guard)) return undefined;
  return { stay: n, keep: keep as Keep, guard: guard as Guard };
}
