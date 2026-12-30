import assert from "node:assert/strict";
import { test } from "node:test";
import own from "../../../../../../content/systems/performance/profiling-tracing-flame-graphs-experiments/case_fixtures.json" with { type: "json" };
import all from "../../../../../../content/systems/performance/profiling-tracing-flame-graphs-experiments/figure_fixtures.json" with { type: "json" };
import { BOXES, CAUGHT, DRAWN, FUNCTIONS, SAMPLES, ceiling, covered, find, step } from "./model.ts";
import { panel, share } from "./render.ts";

const want = all.profiles["1000/0"];

test("box widths and places match a count over the raw py-spy text", () => {
  assert.equal(SAMPLES, want.samples);
  const by = new Map(BOXES.map((b) => [b.id, b]));
  assert.ok(want.paths.length > 40);
  for (const p of want.paths) {
    const b = by.get(p.node)!;
    assert.deepEqual([b.samples, b.own, b.left], [p.inclusive, p.self, p.left], String(p.node));
  }
});

test("own time and time on the stack match, function by function", () => {
  const got = Object.fromEntries(FUNCTIONS.map((f) => [`${f.name}|${f.place}`, [f.own, f.inclusive]]));
  assert.deepEqual(got, own.functions);
  assert.equal(CAUGHT, 191);
});

test("a search counts each sample once", () => {
  for (const [q, n] of Object.entries(own.search)) {
    const hits = find(q);
    assert.equal(covered((f) => hits.has(f)), n, q);
  }
});

test("the numbers the note quotes", () => {
  const f = (name: string) => FUNCTIONS.find((x) => x.name === name)!;
  const [run, apply, ends] = ["InlineProcessor.run", "InlineProcessor.__applyPattern", "LinkInlineProcessor._findBracketEnds"].map(f);
  assert.deepEqual([share(run.inclusive), share(run.own)], ["61.3%", "2.5%"]);
  assert.deepEqual([share(apply.own), apply.rank], ["22.0%", 1]);
  assert.deepEqual([share(ends.own), ends.rank, ends.own === ends.inclusive], ["20.1%", 2, true]);
  assert.equal(share(apply.own + ends.own), "42.1%");
  const boxes = DRAWN.filter((b) => FUNCTIONS[b.fn] === ends).map((b) => share(b.samples));
  assert.deepEqual(boxes, ["7.9%", "12.1%"]);
  assert.equal(ceiling(ends.own / SAMPLES).toFixed(2), "1.25");
  assert.match(panel({ fn: FUNCTIONS.indexOf(ends) }), /two boxes/);
  const label = f("ReferenceInlineProcessor.handleMatch");
  assert.equal(share(label.inclusive), "13.9%");
  assert.equal(ceiling(label.inclusive / SAMPLES).toFixed(2), "1.16");
});

test("arrow keys stay in the picture and undo each other", () => {
  for (const b of DRAWN) {
    for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) assert.ok(DRAWN.includes(step(b, key)));
    const up = step(b, "ArrowUp");
    if (up !== b) assert.equal(step(up, "ArrowDown"), b);
  }
});
