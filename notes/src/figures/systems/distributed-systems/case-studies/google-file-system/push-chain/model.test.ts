import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { arrivals, BYTES, finish, RATE, WAYS } from "./model.ts";

const file = new URL("../../../../../../../content/systems/distributed-systems/case-studies/gfs-experiments/results.jsonl", import.meta.url);
const rows = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("recorded medians are those of results.jsonl, 0.1 to 2.2 ms above the model", () => {
  for (const w of WAYS) {
    const ms: number[] = rows.filter((r) => r.topology === w.topology && r.piece === w.piece && r.replicas === 3 && r.latency_ms === 0).flatMap((r) => r.elapsed_ms).sort((a: number, b: number) => a - b);
    assert.equal(ms.length, 30, w.key);
    assert.ok(Math.abs((ms[14] + ms[15]) / 2 - w.recorded) < 0.011, w.key);
    const over = w.recorded - finish(w);
    assert.ok(over > 0.1 && over < 2.2, `${w.key} ${over}`);
  }
});

test("the last byte arrives at B/T + (R-1)s/T", () => {
  for (const piece of [1000, 4096, 65_536, 262_144, 500_000, BYTES])
    for (const replicas of [1, 2, 3, 5]) {
      const last = arrivals({ topology: "chain", piece }, replicas).at(-1)!.at(-1)![1];
      assert.ok(Math.abs(last - (BYTES + (replicas - 1) * piece) / RATE) < 1e-6);
    }
});
