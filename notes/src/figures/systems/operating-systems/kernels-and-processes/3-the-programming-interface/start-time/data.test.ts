import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { held, start, type Row } from "./model.ts";

const file = new URL("../../../../../../../content/systems/operating-systems/kernels-and-processes/3-the-programming-interface-experiments/spawn_results.jsonl", import.meta.url);
const rows: Row[] = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const data = JSON.parse(readFileSync(new URL("./data.json", import.meta.url), "utf8"));

test("the drawing holds the medians of the recorded runs", () => {
  const sizes = [...new Set(rows.filter((r) => !r.huge).map((r) => r.mib))].sort((a, b) => a - b);
  const want = sizes.map((mib) => {
    const ms = (m: Parameters<typeof start>[1]) => Number(start(rows, m, mib).toFixed(2));
    return { mib: held(mib), fork: ms("fork+exec"), spawn: ms("posix_spawn"), vfork: ms("vfork+exec") };
  });
  assert.deepEqual(data.points, want);
});
