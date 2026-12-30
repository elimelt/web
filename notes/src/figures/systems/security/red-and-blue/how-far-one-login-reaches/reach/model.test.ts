import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { arrow, byId, CHANGES, counts, MACHINES, parse, reach, start, story, type Change } from "./model.ts";
import { render } from "./render.ts";

const run = JSON.parse(readFileSync("content/systems/security/red-and-blue/how-far-one-login-reaches-experiments/reach.json", "utf8"));
const sets: Change[][] = [...Array(32).keys()].map((n) => CHANGES.map((c) => c.id).filter((_, i) => n & (1 << i)));
const worst = (...on: Change[]) => counts(on).worst;

test("the figure and the program reach the same machines, from all 30 starts under all 32 sets", () => {
  assert.deepEqual(MACHINES.map((m) => m.id), run.names);
  for (const on of sets)
    for (const m of MACHINES) {
      const got = reach(m.id, on);
      assert.equal(MACHINES.map((x) => (got.has(x.id) ? "1" : "0")).join(""), run.reach[on.join("+")][m.id], `${m.id} with ${on}`);
    }
});

test("each machine is reached over an arrow that is there, one step after the last", () => {
  for (const on of sets)
    for (const m of MACHINES) {
      const got = reach(m.id, on);
      for (const [id, f] of got) {
        if (!f) continue;
        assert.equal(arrow(f.from, byId.get(id)!, on), f.way);
        assert.equal(got.get(f.from.id)?.step ?? 0, f.step - 1);
      }
      assert.equal(story({ start: m.id, on }).length > 0, true);
    }
});

test("what the note says about pairs", () => {
  for (const c of CHANGES) assert.equal(worst(c.id), 30);
  const good = sets.filter((s) => s.length === 2 && worst(...s) === 1).map((s) => s.join("+"));
  assert.deepEqual(good, ["own+visits", "refuse+gate"]);
  assert.equal(worst("visits", "gate"), 20);
  assert.equal(worst("own", "refuse"), 30);
  assert.equal(worst("own", "gate"), 30);
  assert.equal(worst("refuse", "visits"), 30);
});

test("who refuses laptops: the laptops and the administrators' machines, and no server", () => {
  const { says } = CHANGES.find((c) => c.id === "refuse")!;
  assert.match(says, /^Laptops and the administrators’ machines refuse connections from laptops$/);
  // Oda's account lies on Laptop 4 and would open every one of them.
  const l4 = byId.get("l4")!;
  for (const m of MACHINES) if (m !== l4) assert.equal(arrow(l4, m, ["refuse"]) === null, m.kind !== "server", m.id);
  const results = readFileSync("content/systems/security/red-and-blue/how-far-one-login-reaches-experiments/results.txt", "utf8");
  assert.match(results, /administrators' machines still take laptops: worst 30, from l4 l11 l13 l18\n/);
});

test("one habit against three changes", () => {
  const on: Change[] = ["own", "refuse", "out"];
  const bad = MACHINES.filter((m) => m.kind === "laptop" && reach(m.id, on).size > 1);
  assert.deepEqual(bad.map((m) => m.id), ["l4", "l11", "l13", "l18"]);
  for (const m of bad) assert.equal(reach(m.id, on).size, 30);
});

test("with all five, any one may lapse and laptops still reach nothing; five machines reach all", () => {
  const all = CHANGES.map((c) => c.id);
  for (const c of all) assert.equal(worst(...all.filter((x) => x !== c)), 1);
  const { each, average } = counts(all);
  assert.deepEqual([...each].filter(([, n]) => n === 30).map(([id]) => id), ["m-oda", "m-thijs", "directory", "updates", "backup"]);
  assert.equal([...each.values()].filter((n) => n === 1).length, 25);
  assert.equal(average.toFixed(1), "5.8");
});

test("states from the text, and the drawing", () => {
  assert.deepEqual(parse("8/own+visits"), { start: "l8", on: ["own", "visits"] });
  assert.equal(parse("shop/all")!.on.length, 5);
  assert.equal(parse("99"), null);
  assert.equal(parse("8/x"), null);
  assert.equal(render(start).match(/data-start/g)!.length, 30);
  assert.equal(render(start).match(/<path class="s/g)!.length, 58);
});
