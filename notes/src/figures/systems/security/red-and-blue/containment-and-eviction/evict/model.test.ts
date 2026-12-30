import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { GROW, HOURS, parse, PAUSE, run, RULES, rulesOf, start, sum, type Act, type Rules, type Sum } from "./model.ts";
import { columns, render, SLOTS } from "./render.ts";

const root = new URL("../../../../../../../content/systems/security/red-and-blue/", import.meta.url);
const note = readFileSync(new URL("containment-and-eviction.mdx", root), "utf8");

const plans: Act[][] = Array.from({ length: 1 << HOURS }, (_, i) =>
  i.toString(2).padStart(HOURS, "0").split("").map((b) => (b === "1" ? "C" : "L")));

/** The same rules once more, with counters in place of a list of things. */
function count(plan: Act[], { hidden, grow, pause, hours }: Rules): Sum {
  let [known, unknown, harm] = [1, hidden, 0];
  let from = 0; // the first hour in which the harm goes on
  for (let h = 0; h < hours; h++) {
    if (h >= from) harm++;
    if (plan[h] === "L") {
      if (unknown > 0) [known, unknown] = [known + 1, unknown - 1];
    } else if (known > 0) {
      known = 0;
      if (unknown === 0) return { out: h + 1, left: 0, harm };
      unknown++;
      from = h + 1 + pause;
    }
    if (grow > 0 && (h + 1) % grow === 0) unknown++;
  }
  return { out: null, left: known + unknown, harm };
}

/** Over all plans that begin with this act: the quickest way out, and the least harm. */
function best(first: Act, rules: Rules) {
  const all = plans.filter((p) => p[0] === first).map((p) => count(p, rules));
  return { out: Math.min(...all.map((x) => x.out ?? Infinity)), harm: Math.min(...all.map((x) => x.harm)) };
}

test("a second model agrees on all 4,096 plans, under other rules too", () => {
  for (const hidden of [0, 3, 5]) for (const grow of [0, 1, 3]) for (const pause of [0, 1, 3]) {
    const rules = { ...RULES, hidden, grow, pause };
    for (const p of plans) assert.deepEqual(sum(p, rules), count(p, rules), p.join(""));
  }
});

test("what the text says about the six settings", () => {
  for (const grow of GROW) for (const pause of PAUSE) {
    const [look, cut] = [best("L", { ...RULES, grow, pause }), best("C", { ...RULES, grow, pause })];
    if (grow === 1) assert.deepEqual([look.out, cut.out], [Infinity, Infinity]);
    else assert.ok(look.out < cut.out, "looking first is the quickest way out");
    if (pause === 3) assert.ok(cut.harm < look.harm, "cutting first does less harm");
    else assert.ok(cut.harm >= look.harm, "cutting first never does less harm");
  }
});

test("what the fold says about wider settings", () => {
  for (const grow of [0, 1, 2, 3, 4]) for (const pause of [0, 1, 2, 3, 4, 5]) {
    // Nothing hidden: one cut ends it, and looking first is never better.
    const one = { ...RULES, hidden: 0, grow, pause };
    assert.deepEqual(best("C", one), { out: 1, harm: 1 });
    for (const hidden of [1, 2, 3, 4, 5]) {
      const rules = { ...RULES, hidden, grow, pause };
      const [look, cut] = [best("L", rules), best("C", rules)];
      if (grow === 1) assert.deepEqual([look.out, cut.out], [Infinity, Infinity]);
      else assert.ok(look.out < cut.out);
      if (pause >= 2) assert.ok(cut.harm < look.harm);
      if (pause === 0) assert.ok(cut.harm >= look.harm);
    }
  }
  assert.deepEqual([0, 3, 2].map((grow) => best("L", { ...RULES, grow }).out), [4, 5, 6]);
});

test("the states that the text describes", () => {
  const is = (text: string) => sum(parse(text)!.plan, rulesOf(parse(text)!));
  assert.deepEqual(sum(start.plan, rulesOf(start)), { out: null, left: 4, harm: 1 });
  assert.equal(new Set(run(start.plan).flatMap((h) => h.holds.filter((x) => x.cut).map((x) => x.id))).size, 6);
  assert.deepEqual(is("LLLC/0/3"), { out: 4, left: 0, harm: 4 });
  assert.deepEqual(is("CLLCLLCLLC/0/3"), { out: 10, left: 0, harm: 1 });
  assert.deepEqual([is("LLLC/3/3").out, is("LLLC/3/3").harm], [null, 9]);
  assert.deepEqual(is("LLLLC/3/3"), { out: 5, left: 0, harm: 5 });
  assert.deepEqual([is("LLLLLLLLLLLC/1/3").out, is("LLLLLLLLLLLC/1/3").harm], [null, 12]);
  assert.deepEqual(is("CLCLCLCLCLCL/0/0"), { out: null, left: 4, harm: 12 });
});

test("every phrase in the note names a state", () => {
  const states = [...note.matchAll(/<Try on="evict" do="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(states.length >= 3);
  for (const s of states) assert.ok(parse(s), s);
  for (const s of ["", "X", "L".repeat(13), "L/2/3", "L/0/1", "L/0"]) assert.equal(parse(s), null);
});

test("no plan runs out of columns, no two things share one, and every plan draws", () => {
  for (const grow of GROW) for (const p of plans) {
    const hours = run(p, { ...RULES, grow });
    const at = columns(hours);
    assert.ok(Math.max(...at.values()) < SLOTS);
    for (const h of hours) assert.equal(new Set(h.holds.map((x) => at.get(x.id))).size, h.holds.length);
    assert.ok(!/undefined|NaN/.test(render({ plan: p, grow, pause: 0 })));
  }
  assert.equal((render(start, true).match(/ disabled/g) ?? []).length, HOURS + GROW.length + PAUSE.length);
  assert.ok(!render(start).includes(" disabled"));
});

test("the table of repairs is the script's output", () => {
  const lines = readFileSync(new URL("containment-and-eviction-experiments/still_works.txt", root), "utf8").split("\n\n")[0].split("\n").slice(2);
  const held = ["password", "session", "key", "token", "added account"];
  const says = lines.map((l) => {
    const marks = l.slice(28).trim().split(/\s+/);
    assert.equal(marks.length, held.length);
    return held.filter((_, i) => marks[i] === "works").join(", ") || "nothing";
  });
  const rows = note.split("| Repair |")[1].split("\n\n")[0].split("\n").slice(2).map((r) => r.split("|")[2].trim());
  assert.equal(rows.length, 9);
  assert.deepEqual(rows, says);
});

test("scripts that the note links are there", () => {
  for (const [, f] of note.matchAll(/\]\((containment-and-eviction-experiments\/[^)]+)\)/g)) assert.ok(existsSync(new URL(f, root)), f);
});
