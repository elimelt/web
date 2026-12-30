import assert from "node:assert/strict";
import { test } from "node:test";
import { date, GUARDS, KEEPS, OLDEST, parse, run, says, start, TODAY, type Guard, type Keep, type State } from "./model.ts";
import { render } from "./render.ts";

// A second version that shares no code: a simulation of 400 days. Every evening a copy is added and every
// copy too old for all rules is removed. On the last day the intruder deletes what they can.
function shelf(keep: Keep, guard: Guard, stay: number) {
  const end = Date.UTC(2026, 11, 16) / 86_400_000;
  let on: { day: number; dirty: boolean; week: number; month: number }[] = [];
  for (let day = end - 400; day < end; day++) {
    const d = new Date(day * 86_400_000);
    on.push({ day, dirty: day >= end - stay, week: d.getUTCDay(), month: d.getUTCDate() });
    const now = day + 1;
    on = on.filter((c) => {
      const age = now - c.day;
      const rules = [age <= 14];
      if (keep !== "nights") rules.push(c.week === 0 && age <= 56);
      if (keep === "months") rules.push(c.week === 0 && c.month < 8 && age <= 182);
      return rules.includes(true);
    });
  }
  const left = on.filter((c) => guard === "lock" || (guard === "safe" && c.week === 0) || (guard === "lock30" && end - c.day <= 30));
  const clean = left.filter((c) => !c.dirty).map((c) => end - c.day);
  return {
    all: on.length,
    left: left.length,
    last: clean.length ? Math.min(...clean) : undefined,
    newest: left.length ? Math.min(...left.map((c) => end - c.day)) : undefined,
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
  // The start: 24 copies, 16 of them left, none clean.
  const o = run(start);
  assert.deepEqual([o.copies.length, o.left, o.last], [24, 16, undefined]);
  // Locked until they expire: Sunday 4 October, 73 days back.
  assert.equal(at("57/months/lock").last, 73);
  assert.equal(date(73).toISOString().slice(0, 10), "2026-10-04");
  assert.equal(at("57/months/safe").last, 73);
  assert.deepEqual([at("57/months/lock").left, at("57/months/lock").newest], [24, 1]);
  // A lock of 30 days saves a clean copy for a visit of 23 days, and for no longer one.
  for (let stay = 0; stay < OLDEST; stay++) assert.equal(run({ ...start, stay }).last !== undefined, stay <= 23);
  assert.equal(at("23/months/lock30").last, 24);
  assert.deepEqual([at("57/months/safe").left, at("57/months/none").left], [12, 0]);
  assert.deepEqual([at("57/weeks/lock").left, at("57/weeks/lock").copies.length], [20, 20]);
  // Eight weeks of Sundays: the oldest is 52 days old, made after the entry.
  assert.equal(at("57/weeks/lock").last, undefined);
  assert.equal(Math.max(...at("57/weeks/lock").copies.map((c) => c.age)), 52);
  // Fourteen days unnoticed, fourteen nights kept: every copy is from after the entry.
  assert.equal(at("14/nights/lock").last, undefined);
  assert.equal(at("14/weeks/lock").last, 17);
  assert.equal(at("0/nights/lock").last, 1);
  assert.equal(at("122/months/lock").last, 136);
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
  assert.match(says(parse("57/months/lock")!).tail, /Orders up to yesterday .* 20 later copies/);
  assert.match(says(parse("57/months/safe")!).tail, /Orders up to Sunday December 13/);
  for (const keep of KEEPS)
    for (const guard of GUARDS)
      for (const stay of [0, 1, 2, 3, 16, 57, OLDEST - 1]) {
        const html = render({ stay, keep, guard });
        assert.doesNotMatch(html, /undefined|NaN|\b1 days|the 1 /);
        assert.equal(html.match(/data-age/g)?.length, OLDEST + 1);
      }
  for (const bad of ["", "57", "-1/months/lock", "999/months/lock", "3.5/weeks/lock", "3/x/lock"]) assert.equal(parse(bad), undefined);
});
