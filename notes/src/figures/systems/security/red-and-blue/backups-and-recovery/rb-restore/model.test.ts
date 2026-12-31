import assert from "node:assert/strict";
import { test } from "node:test";
import { date, GUARDS, KEEPS, OLDEST, parse, run, says, start, TODAY, type Guard, type Keep, type State } from "./model.ts";
import { render } from "./render.ts";

// A second version that shares no code: restic's ApplyPolicy (internal/data/snapshot_policy.go, v0.20.0) for the
// "within" rules, run every evening for 400 days on a list of snapshots taken at 23:00. On the last day the
// intruder deletes what they can.
const DAY = 86_400_000;
const isoWeek = (t: number) => Math.floor((t / DAY + 3) / 7);
const month = (t: number) => new Date(t).toISOString().slice(0, 7);
const RULES: { bucket: (t: number) => string | number; days: number; months: number; from: Keep[] }[] = [
  { bucket: (t) => Math.floor(t / DAY), days: 14, months: 0, from: ["nights", "weeks", "months"] },
  { bucket: isoWeek, days: 56, months: 0, from: ["weeks", "months"] },
  { bucket: month, days: 0, months: 6, from: ["months"] },
];
function forget(list: number[], keep: Keep): number[] {
  const latest = new Date(Math.max(...list));
  const kept = new Set<number>();
  for (const rule of RULES.filter((r) => r.from.includes(keep))) {
    const cut = Date.UTC(latest.getUTCFullYear(), latest.getUTCMonth() - rule.months, latest.getUTCDate() - rule.days, latest.getUTCHours());
    let last: string | number = "";
    [...list].sort((x, y) => y - x).forEach((t, nr) => {
      if (t <= cut) return;
      const val = rule.bucket(t);
      if (val !== last || nr === list.length - 1) kept.add(t);
      last = val;
    });
  }
  return [...kept];
}
/** Closing copies of a week or a month that the policy keeps. */
const closes = (t: number, keep: Keep) => (keep !== "nights" && isoWeek(t) !== isoWeek(t + DAY)) || (keep === "months" && month(t) !== month(t + DAY));
const shelves = new Map(
  KEEPS.map((keep) => {
    let on: number[] = [];
    const end = Date.parse(TODAY);
    for (let day = end - 400 * DAY; day < end; day += DAY) on = forget([...on, day + 23 * 3_600_000], keep);
    return [keep, on.map((t) => ({ age: Math.ceil((end - t) / DAY), long: closes(t, keep) }))] as const;
  }),
);
function shelf(keep: Keep, guard: Guard, stay: number) {
  const on = shelves.get(keep)!;
  const left = on.filter((c) => guard === "lock" || (guard === "safe" && c.long) || (guard === "lock30" && c.age <= 30)).map((c) => c.age);
  const clean = left.filter((age) => age > stay);
  return {
    all: on.length,
    left: left.length,
    last: clean.length ? Math.min(...clean) : undefined,
    newest: left.length ? Math.min(...left) : undefined,
    later: left.length - clean.length,
  };
}

test("every state agrees with a simulation day by day", () => {
  for (const keep of KEEPS)
    for (const guard of GUARDS)
      for (let stay = 0; stay < OLDEST; stay++) {
        const o = run({ stay, keep, guard });
        assert.deepEqual({ all: o.copies.length, left: o.left, last: o.last, newest: o.newest, later: o.later }, shelf(keep, guard, stay), `${stay}/${keep}/${guard}`);
      }
});

test("what the page says about the figure", () => {
  const at = (text: string) => run(parse(text)!);
  assert.equal(new Date(Date.parse(TODAY)).getUTCDay(), 3);
  // The start: 26 copies, 17 of them left, none clean.
  const o = run(start);
  assert.deepEqual([o.copies.length, o.left, o.last], [26, 17, undefined]);
  // Locked until they expire: Wednesday 30 September, 77 days back.
  assert.equal(at("57/months/lock").last, 77);
  assert.equal(date(77).toISOString().slice(0, 10), "2026-09-30");
  assert.equal(at("57/months/safe").last, 77);
  assert.deepEqual([at("57/months/lock").left, at("57/months/lock").newest], [26, 1]);
  // A lock of 30 days saves a clean copy for a visit of 23 days, and for no longer one.
  for (let stay = 0; stay < OLDEST; stay++) assert.equal(run({ ...start, stay }).last !== undefined, stay <= 23);
  assert.equal(at("23/months/lock30").last, 24);
  assert.deepEqual([at("57/months/safe").left, at("57/months/none").left], [14, 0]);
  assert.deepEqual([at("57/weeks/lock").left, at("57/weeks/lock").copies.length], [20, 20]);
  // Eight weeks of Sundays: the oldest is 52 days old, made after the entry.
  assert.equal(at("57/weeks/lock").last, undefined);
  assert.equal(Math.max(...at("57/weeks/lock").copies.map((c) => c.age)), 52);
  // Fourteen days unnoticed, fourteen nights kept: every copy is from after the entry.
  assert.equal(at("14/nights/lock").last, undefined);
  assert.equal(at("14/weeks/lock").last, 17);
  assert.equal(at("14/months/lock30").last, 16);
  assert.equal(at("9/months/lock30").last, 10);
  assert.equal(at("0/nights/lock").last, 1);
  assert.equal(at("122/months/lock").last, 138);
  assert.equal(at("122/months/lock30").last, undefined);
  // The Irish health service: 18 March to 14 May 2021.
  assert.equal((Date.UTC(2021, 4, 14) - Date.UTC(2021, 2, 18)) / 86_400_000, 57);
});

test("a longer lock or longer retention never makes the result worse", () => {
  const worth = (s: State) => run(s).last ?? Infinity;
  for (let stay = 0; stay < OLDEST; stay++) {
    for (const guard of GUARDS) assert.ok(worth({ stay, keep: "months", guard }) <= worth({ stay, keep: "weeks", guard }) && worth({ stay, keep: "weeks", guard }) <= worth({ stay, keep: "nights", guard }));
    for (const keep of KEEPS) for (const guard of GUARDS) assert.ok(worth({ stay, keep, guard: "lock" }) <= worth({ stay, keep, guard }));
  }
});

test("sentences and markup", () => {
  assert.match(says({ ...start, guard: "none" }).head, /No copy is left/);
  assert.match(says(parse("57/months/lock")!).tail, /Later data, up to yesterday, .* 22 later copies/);
  assert.match(says(parse("57/months/safe")!).tail, /Later data, up to Sunday December 13/);
  for (const keep of KEEPS)
    for (const guard of GUARDS)
      for (const stay of [0, 1, 2, 3, 16, 57, OLDEST - 1]) {
        const html = render({ stay, keep, guard });
        assert.doesNotMatch(html, /undefined|NaN|\b1 days|the 1 /);
        assert.equal(html.match(/data-age/g)?.length, OLDEST + 1);
      }
  for (const bad of ["", "57", "-1/months/lock", "999/months/lock", "3.5/weeks/lock", "3/x/lock"]) assert.equal(parse(bad), undefined);
});
