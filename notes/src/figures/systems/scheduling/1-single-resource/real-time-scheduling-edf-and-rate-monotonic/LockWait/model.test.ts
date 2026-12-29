import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { finish, run } from "./model.ts";

test("every setting matches pi_sim.py, an independent simulator", () => {
  const cases = JSON.parse(readFileSync(new URL("./fixture.json", import.meta.url), "utf8"));
  assert.equal(cases.length, 24);
  for (const { length, inherit, ran, locked } of cases) {
    const got = run(length, inherit);
    assert.deepEqual(got.map((x) => x.task), ran);
    assert.deepEqual(got.map((x) => x.locked), locked);
  }
});

test("without inheritance the wait grows with the radio job, with it it doesn't", () => {
  for (let n = 1; n <= 12; n++) {
    assert.equal(finish(run(n, false)), 6 + n);
    assert.equal(finish(run(n, true)), 6);
  }
});
