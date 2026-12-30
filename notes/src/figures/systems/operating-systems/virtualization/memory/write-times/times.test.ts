import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { NS, at, slow } from "./render.ts";

const kept = new URL("../../../../../../../content/systems/operating-systems/virtualization/memory-experiments/", import.meta.url);
const middle = (n: number[]) => [...n].sort((a, b) => a - b)[32];

test("the two programs that the guest had used stand out in every recording", () => {
  for (const f of ["guess-1", "guess-2", "guess-3", "guess-other"]) {
    const { running, ns } = JSON.parse(readFileSync(new URL(`${f}.json`, kept), "utf8"));
    for (const [name, times] of Object.entries<number[]>(ns)) {
      assert.equal(times.length, 64);
      const slowOnes = times.filter((n) => n > 1500).length;
      if (running.includes(name)) assert.ok(slowOnes === 64 && middle(times) > 2000, `${f} ${name}`);
      else assert.ok(slowOnes <= 4 && middle(times) < 32, `${f} ${name} ${slowOnes}`);
    }
  }
});

test("the drawn run is the first one kept", () => {
  assert.deepEqual(NS, JSON.parse(readFileSync(new URL("guess-1.json", kept), "utf8")).ns);
  assert.equal(slow("perl"), 64);
  assert.ok(at(28) < at(300) && at(300) < at(2300) && at(1e9) === 100);
});
