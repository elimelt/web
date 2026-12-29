import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fate, leave, pick, scale, type Kind } from "./model.ts";

// What Linux 6.18 did, recorded by leave.py in the note's experiments, with the hash that it used.
const real = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/networks/linux-stack/several-cores-experiments/leave.json", import.meta.url), "utf8"));
const group = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

test("scale cuts the hashes into equal parts", () => {
  assert.equal(scale(0, 4), 0);
  assert.equal(scale(0x3fffffff, 4), 0);
  assert.equal(scale(0x40000000, 4), 1);
  assert.equal(scale(0xffffffff, 4), 3);
});

test("every datagram went to the server that the model picks, while servers left one by one", () => {
  let n = 0;
  for (const run of real.udp) {
    let g = group(run.servers);
    for (const step of run.steps) {
      const before = g;
      if (step.left !== null) g = leave(g, step.left);
      run.hash.forEach((h: number, i: number) => {
        assert.equal(step.server[i], pick(g, h));
        assert.equal(fate("udp", h, before, g).server, step.server[i]);
        n++;
      });
    }
  }
  assert.equal(n, 7000);
});

test("every connection met the fate that the model gives it", () => {
  let lost = 0;
  for (const run of real.tcp) {
    const before = group(run.servers);
    const after = leave(before, run.gone);
    for (const f of run.flows) {
      const want = fate(f.state as Kind, f.hash, before, after, run.migrate === 1);
      assert.equal(f.reset, want.fate === "lost");
      if (!f.reset) assert.equal(f.server, want.server);
      lost += Number(f.reset);
    }
  }
  assert.ok(lost > 100);
});
