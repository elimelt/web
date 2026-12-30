import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CAUSES, JOBS, RUNS, THINGS, total, type Run } from "./model.ts";
import { SAY, bars, board } from "./render.ts";

const DIR = new URL("../../../../../../../content/systems/operating-systems/virtualization/cpu-experiments/runs/", import.meta.url);
const MARK = { clock: 4, sleep: 8, turns: 10 } as const;

test("each run's causes add up to the exits that the trace counted", () => {
  for (const run of Object.keys(RUNS) as Run[]) {
    const text = readFileSync(new URL(`${run}.txt`, DIR), "utf8");
    for (const job of JOBS) {
      let exits = 0;
      let out = 0;
      for (const [, kind, reason, n] of text.matchAll(new RegExp(`^([XU]) ${MARK[job]} (\\S+) (\\d+)`, "gm"))) {
        if (kind === "X") exits += Number(n);
        else if (reason === "KVM_EXIT_MMIO") out += Number(n);
      }
      const c = RUNS[run][job];
      assert.equal(total(c), exits - 1, `${run} ${job}`); // one is the mark
      assert.equal(c.read, out);
      assert.ok(c.other <= 40, `${run} ${job}: ${c.other} exits without a named cause`);
      for (const k of CAUSES) assert.ok(c[k] >= 0);
    }
  }
});

test("a thing changes sides when moved, except cpuid", () => {
  const right = (html: string) => (html.match(/cs-shared/g) ?? []).length;
  assert.equal(right(board(null)), 2);
  assert.equal(right(board("clock")), 1);
  assert.equal(right(board("wait")), 3);
  assert.equal(right(board("cpuid")), 2);
  for (const t of THINGS) assert.ok(SAY[t.id]);
});

test("every bar fits the shared scale", () => {
  for (const run of Object.keys(RUNS) as Run[]) for (const [, w] of bars(run).matchAll(/(?:width|left):([\d.]+)%/g)) assert.ok(Number(w) <= 100);
});
