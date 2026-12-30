import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { TASKS, USUAL, fresh, left, stageEnd, wins } from "./model.ts";
import { render, verdict } from "./render.ts";

const lab = fileURLToPath(new URL("../../../../../../../content/systems/scheduling/4-cluster-and-datacenter/straggler-lab", import.meta.url));

test("the printed Python decides the same for the five tasks", () => {
  const out = execFileSync("python3", ["-c", `
import json, sys
sys.path.insert(0, sys.argv[1])
from copy_rule import Running, minutes_left, should_copy
print(json.dumps([[minutes_left(t), should_copy(t, ${USUAL}, True), should_copy(t, ${USUAL}, False)]
  for t in [Running(*x) for x in json.loads(sys.argv[2])]]))`, lab, JSON.stringify(TASKS.map((t) => [t.gb, t.done, t.minutes]))], { encoding: "utf8" });
  JSON.parse(out).forEach(([l, idle, busy]: [number, boolean, boolean], i: number) => {
    const t = TASKS[i];
    assert.ok(Math.abs(l - left(t)) < 1e-9);
    assert.equal(idle, wins(t), t.name);
    assert.equal(busy, 2 * fresh(t) < left(t), t.name);
  });
});

test("only a copy of D moves the end, from 48 to 34 minutes", () => {
  assert.deepEqual(TASKS.map(left).map(Math.round), [4, 34, 9, 48, 15]);
  assert.equal(stageEnd(), 48);
  assert.deepEqual(TASKS.map((t) => stageEnd(t.name)), [48, 48, 48, 34, 48]);
  assert.ok(!/NaN|undefined/.test(render() + TASKS.map((t) => verdict(t.name)).join("")));
});
