// Half a year of copies of a made-up shop. A copy is made at the end of every day and thrown away by a
// rule of age. An intruder comes in on one day, is noticed today, and just before that deletes every
// copy that an administrator's rights can delete. Which copies are left, and which of them are older
// than the intruder?

export const TODAY = "2026-12-16";
export const WEEKS = 26;

export const KEEPS = ["nights", "weeks", "months"] as const;
export const GUARDS = ["none", "lock30", "safe", "lock"] as const;
export type Keep = (typeof KEEPS)[number];
export type Guard = (typeof GUARDS)[number];
export interface State {
  /** Days between the intruder's first day and today. 0: noticed on the day they came. */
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

/** Limits of age in days: every night, the Sundays, the first Sunday of each month. */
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
  /** Made before the intruder's first day. The copy of that day's evening is already in doubt. */
  clean: boolean;
}
export interface Outcome {
  copies: Copy[];
  left: number;
  /** Age of the newest copy that is still there and older than the intruder. */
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

export const words = (age: number): string => date(age).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(",", "");
export const short = (age: number): string => date(age).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);

export function says(s: State): { head: string; tail: string; ok: boolean } {
  const o = run(s);
  const all = o.copies.length;
  if (!o.left) return { ok: false, head: "No copy is left.", tail: `There were ${all}, and the intruder’s account could delete every one of them.` };
  if (o.last === undefined) {
    const lost = o.copies.some((c) => c.gone && c.clean);
    const why = lost ? "Older ones existed, and the intruder deleted them." : "Anything older had already been thrown away when its time was up.";
    const still = o.left === all ? `All ${all}` : `${o.left} of the ${all}`;
    return { ok: false, head: "No clean copy is left.", tail: `${still} copies are still there, but the intruder was already inside when they were made. ${why}` };
  }
  const head = `Last clean copy: ${words(o.last)}, ${days(o.last)} back.`;
  if (!o.later) return { ok: true, head, tail: "Whatever was done since then is lost." };
  const until = o.newest === 1 ? "yesterday" : words(o.newest!);
  return { ok: true, head, tail: `Programs and settings go back to that day. Orders up to ${until} can be checked and taken over from the ${o.later === 1 ? "one later copy" : `${o.later} later copies`}.` };
}

/** "57/months/lock30" */
export function parse(text: string): State | undefined {
  const [stay, keep, guard] = text.split("/");
  const n = Number(stay);
  if (!Number.isInteger(n) || n < 0 || n >= OLDEST || !KEEPS.includes(keep as Keep) || !GUARDS.includes(guard as Guard)) return undefined;
  return { stay: n, keep: keep as Keep, guard: guard as Guard };
}
