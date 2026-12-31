import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FORMULA, INPUTS, NAMES, STATES, decide, holds, learn, lit, start, type State } from "./model.ts";
import { clause } from "./render.ts";

const measured = readFileSync(new URL("../../../../../../content/algorithms/optimization/sat-and-smt-experiments/measure.txt", import.meta.url), "utf8");

/** Every assignment of the ten variables that satisfies some clauses. */
const models = (clauses: readonly (readonly number[])[]): number[] =>
  Array.from({ length: 1 << NAMES.length }, (_, m) => m).filter((m) => clauses.every((c) => c.some((l) => ((m >> (Math.abs(l) - 1)) & 1) === (l > 0 ? 1 : 0))));

test("the clauses of the gates allow one assignment for each input, and the last two none", () => {
  assert.equal(FORMULA.length, 25);
  const gates = models(FORMULA.slice(0, -2));
  assert.equal(gates.length, 8);
  for (const m of gates) {
    const bit = (n: string) => (m >> (lit(n) - 1)) & 1;
    const majority = bit("a") + bit("b") + bit("c") > 1 ? 1 : 0;
    assert.deepEqual([bit("u"), bit("v")], [majority, majority]);
  }
  assert.deepEqual(models(FORMULA), []);
});

test("every order of decisions ends without a solution, and each learned clause follows", () => {
  const checked = new Map<string, boolean>();
  const seen = new Set<string>();
  /** left holds wherever the clause before it and the reason both hold. */
  const follows = (before: readonly number[], why: readonly number[], left: readonly number[]): boolean => {
    const key = [before, why, left].join("|");
    if (!checked.has(key)) checked.set(key, models([before, why]).length === models([before, why, left]).length);
    return checked.get(key)!;
  };
  let ends = 0;
  const go = (s: State, depth: number): void => {
    assert.ok(depth < 40);
    const key = JSON.stringify([s.trail.map((x) => x.lit), s.learned]);
    if (seen.has(key)) return;
    seen.add(key);
    if (s.closed) return void ends++;
    if (s.conflict) {
      const { learned, back, steps, violated } = s.conflict;
      assert.ok(back < s.level && learned.length > 0);
      assert.ok(learned.every((l) => holds(s.trail, l) === false));
      assert.equal(learned.filter((l) => s.trail.find((x) => x.lit === -l)!.level === s.level).length, 1);
      // Each step follows from the clause before it and the reason.
      let before = violated;
      for (const x of steps) {
        assert.ok(follows(before, x.why, x.left));
        before = x.left;
      }
      return go(learn(s), depth + 1);
    }
    const free = INPUTS.filter((n) => holds(s.trail, lit(n)) === null);
    assert.ok(free.length > 0, "with all inputs known there is a conflict");
    for (const n of free) for (const l of [lit(n), -lit(n)]) go(decide(s, l), depth + 1);
  };
  go(start(), 0);
  assert.ok(ends > 100);
});

test("the run in the text is the one that the Python solver recorded", () => {
  const units = [...measured.matchAll(/learned: (not )?(\w)\. Back to level (\d)/g)].map((m) => [m[1] ? -lit(m[2]) : lit(m[2]), Number(m[3])]);
  assert.equal(units.length, 4);
  assert.deepEqual(STATES.end.learned.map((c) => [...c]), units.map(([l]) => [l]));
  assert.ok(STATES.end.closed);
  assert.deepEqual([STATES.first.level, STATES.first.conflict!.back], [3, 0]);
  assert.deepEqual(STATES.first.conflict!.steps.map((s) => clause(s.left)), ["¬g ∨ ¬u", "¬g"]);
  assert.deepEqual([STATES.second.level, STATES.third.level], [1, 1]);
  assert.ok(STATES.second.conflict && STATES.third.conflict && !STATES.empty.conflict);
});

test("deciding a = 1 and c = 1 first gives a longer clause and a shorter jump", () => {
  const { conflict, level } = STATES.other;
  assert.equal(level, 2);
  assert.ok(conflict!.learned.length > 1);
  assert.equal(conflict!.back, 1);
  console.log(clause(conflict!.learned), conflict!.steps.length);
});
