import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { HASHES, fate, leave, marks, pick, scale, type Kind } from "./model.ts";
import { legendHtml, marksHtml, nextHtml } from "./render.ts";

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

test("the counts that the text gives", () => {
  const n = (gone: number, stays: boolean): number => marks({ gone, mode: "udp" }).filter((m) => m.fate === "moved" && (m.was !== gone) === stays).length;
  assert.equal(HASHES.length, 48);
  assert.deepEqual([n(0, false), n(0, true), n(2, true)], [13, 25, 4]);
});

test("a red cross is the only sign of a loss, and only TCP without migration draws one", () => {
  for (const gone of [0, 1, 2, 3]) {
    for (const mode of ["udp", "tcp", "migrate"] as const) {
      const html = marksHtml({ gone, mode }) + legendHtml({ gone, mode });
      assert.equal(html.includes("cl-lost"), mode === "tcp");
      assert.equal(html.includes("cl-orphan"), mode !== "tcp");
    }
  }
  assert.notEqual(nextHtml({ gone: 0, mode: "udp" }), nextHtml({ gone: 0, mode: "tcp" }));
});
