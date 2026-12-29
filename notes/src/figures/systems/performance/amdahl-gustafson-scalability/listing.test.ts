import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("serial_share.py prints what the note shows", () => {
  const out = execFileSync("python3", ["content/systems/performance/scaling-experiments/serial_share.py"], { encoding: "utf8" });
  assert.equal(out.trim().split("\n").length, 3);
  assert.ok(readFileSync("content/systems/performance/amdahl-gustafson-scalability.mdx", "utf8").includes(out));
});
