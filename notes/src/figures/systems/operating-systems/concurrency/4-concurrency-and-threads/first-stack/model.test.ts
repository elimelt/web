import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SWAP } from "../swap.ts";
import { WORDS, run } from "./model.ts";

const files = new URL("../../../../../../../content/systems/operating-systems/concurrency/4-concurrency-and-threads-experiments/", import.meta.url);
const native = readFileSync(new URL("forge.jsonl", files), "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("the instructions are those of swap.S", () => {
  const source = readFileSync(new URL("swap.S", files), "utf8");
  const body = source.slice(source.indexOf("\nswap:") + 6, source.indexOf(".size")).trim().split("\n");
  assert.deepEqual(body.map((l) => l.trim()), SWAP);
});

test("every forged stack ends as it does on a real CPU", () => {
  assert.equal(native.length, 2 * WORDS * WORDS);
  for (const n of native) {
    const o = run(n.F, n.S, n.returns);
    const name = JSON.stringify(n);
    if (n.f === "never ran") {
      assert.ok(o.end === "fault" || o.end === "zero", name);
      assert.equal(o.end === "zero", n.at === "0", name);
      assert.equal(o.sp, n.sp, name);
    } else if (n.f === "died in printf") assert.equal(o.end, "printf", name);
    else {
      assert.equal(o.end, n.returns ? "f returned" : "works", name);
      if (n.returns) assert.deepEqual([o.sp, n.at], [n.sp, "0"], name);
    }
  }
});

test("only two placements work", () => {
  const good = native.filter((n) => run(n.F, n.S, n.returns).end === "works").map((n) => [n.F, n.S]);
  assert.deepEqual(good, [[2, 8], [4, 10]]);
});
