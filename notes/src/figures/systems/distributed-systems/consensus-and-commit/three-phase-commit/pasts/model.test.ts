import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { answer, demand, type Known, type Proto, type Record } from "./model.ts";

const dir = "../../../../../../../content/systems/distributed-systems/consensus-and-commit/non-blocking-two-phase-commit-experiments/";
const want: { [key: string]: [string[], string[]] } = JSON.parse(readFileSync(new URL(dir + "pasts.json", import.meta.url), "utf8"));
const RECORDS: Record[] = ["new", "yes", "ready", "commit", "abort"];

test("the same pasts and answers as survivors.py for every set of memories", () => {
  let some = 0;
  for (const proto of ["2pc", "3pc"] as Proto[]) {
    for (const a of [null, ...RECORDS]) for (const b of RECORDS) for (const c of RECORDS) {
      const got = answer(proto, [a, b, c]);
      const key = `${proto}:${a ?? "silent"},${b},${c}`;
      if (!want[key]) {
        assert.equal(got.fits.length, 0, key);
        continue;
      }
      some++;
      assert.deepEqual(got.fits.map((s) => `${s[0]}-${s[1]}`).sort(), want[key][0], key);
      assert.deepEqual(got.may, want[key][1], key);
    }
  }
  assert.equal(some, Object.keys(want).length);
});

test("claims in the text", () => {
  const known = (a: Record | null, b: Record, c: Record): Known => [a, b, c];
  const two = answer("2pc", known(null, "yes", "yes"));
  assert.deepEqual([two.fits.length, two.may], [8, []]);
  assert.deepEqual([two.fits.filter((s) => demand(s) === "commit").length, two.fits.filter((s) => demand(s) === "abort").length], [2, 5]);
  assert.deepEqual(answer("2pc", known("yes", "yes", "yes")).may, []);
  assert.deepEqual(answer("2pc", known(null, "yes", "new")).may, ["abort"]);
  assert.deepEqual(answer("3pc", known(null, "yes", "yes")).may, ["abort"]);
  assert.deepEqual(answer("3pc", known(null, "ready", "ready")).may, ["commit"]);
  assert.deepEqual(answer("3pc", known(null, "ready", "yes")).may, ["abort", "commit"]);
  assert.equal(answer("3pc", known(null, "commit", "yes")).fits.length, 0);
  // Under 3PC no memories leave the survivors stuck, and no fitting pasts disagree.
  for (const [key, [, may]] of Object.entries(want)) if (key.startsWith("3pc")) assert.ok(may.length, key);
  // Under 2PC only a full set of yes votes does.
  assert.deepEqual(Object.entries(want).filter(([, [, may]]) => !may.length).map(([key]) => key), ["2pc:silent,yes,yes", "2pc:yes,yes,yes"]);
});
