import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { FLUSH, average, simulate } from "./model.ts";
import { MEASURED } from "./render.ts";

test("no commit is told before a flush that began after its record was ready", () => {
  for (const n of [1, 2, 3, 8, 16]) {
    const { commits, flushes } = simulate(n, 20_000);
    for (const c of commits) {
      assert.ok(c.ready <= c.aboard && c.done === c.aboard + FLUSH && flushes[c.flush].start === c.aboard);
      // It took the first flush it could: the one before began too early for it.
      if (c.flush) assert.ok(flushes[c.flush - 1].start < c.ready);
    }
    for (let i = 1; i < flushes.length; i++) assert.ok(flushes[i].start >= flushes[i - 1].start + FLUSH);
  }
});

test("every two flushes in a row carry every client once, so a flush carries half of them", () => {
  assert.equal(average(1), 1);
  for (const n of [2, 4, 8, 16]) {
    const { flushes } = simulate(n, 20_000);
    for (let i = 3; i < flushes.length; i++) assert.equal(flushes[i].carried + flushes[i - 1].carried, n);
    assert.ok(Math.abs(average(n) - n / 2) < 0.01);
  }
});

// The raw results lie in the note's experiments folder.
const file = new URL("../../../../../../content/systems/databases/write-ahead-logging-experiments/groupcommit.jsonl", import.meta.url);
test("the measured numbers are those of the raw results", { skip: !existsSync(file) }, () => {
  const lines: string[] = readFileSync(file, "utf8").trim().split("\n");
  const all: { mode: string; clients: number; tx_per_sync: number }[] = lines.map((l) => JSON.parse(l));
  const rows = all.filter((r) => r.mode === "sync_on");
  for (const [n, m] of Object.entries(MEASURED)) {
    const xs = rows.filter((r) => r.clients === Number(n)).map((r) => r.tx_per_sync);
    assert.ok(xs.length === 3 && Math.abs(xs.reduce((a, b) => a + b) / 3 - m) < 0.05);
  }
});
