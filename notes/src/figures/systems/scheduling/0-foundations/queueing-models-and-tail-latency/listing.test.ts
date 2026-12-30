import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("one_queue.py prints what its comments say", () => {
  const file = "content/systems/scheduling/0-foundations/queueing-lab/one_queue.py";
  const said = [...readFileSync(file, "utf8").matchAll(/^print.*# (\S+)$/gm)].map((m) => m[1]);
  const out = execFileSync("python3", [file], { encoding: "utf8" }).trim().split("\n");
  assert.equal(said.length, 2);
  assert.deepEqual(out, said);
});
