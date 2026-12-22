// Checks the stream laziness model against OpenJDK 21: Trace.java beside the
// lambdas and streams note ran every pipeline of up to three operations, and
// 120 random longer ones, with each of four terminal operations, logging
// each element's arrival at each stage with peek. The model's event order
// must match the recorded log line by line, and its result the printed one.
// Also checks that render() is the finished figure with controls disabled.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/stream-laziness-trace/model.ts");
const r = await load("components/stream-laziness-trace/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(
  readFileSync(path.join(here, "../../../../content/software/java/lambdas-and-streams-stream-laziness-trace/fixtures.json"), "utf8"),
);

test("the recordings cover every pipeline of up to three operations with every terminal", () => {
  assert.equal(fixtures.length, (1 + 5 + 25 + 125 + 120) * 4);
  assert.ok(fixtures.some((f) => f.terminal === "count" && f.log.length === 0 && f.ops.length > 0), "count without traversal");
  assert.ok(fixtures.every((f) => f.terminal !== "none" || f.log.length === 0), "no terminal, no events");
});

test("event order and result match OpenJDK 21 on every recorded pipeline", () => {
  for (const f of fixtures) {
    const t = m.trace(f.ops, f.terminal);
    const got = t.events.map((e) => `${e.stage} ${e.value}`);
    assert.deepEqual(got, f.log, `${f.ops.join(".")}.${f.terminal}`);
    assert.equal(t.result, f.result, `${f.ops.join(".")}.${f.terminal}`);
  }
});

test("origins track each element through map and sorted", () => {
  for (const f of fixtures.slice(0, 400)) {
    const t = m.trace(f.ops, f.terminal);
    for (const e of t.events) assert.equal(e.value.toLowerCase(), m.SOURCE[e.origin]);
    // An element reaches a stage at most once.
    const keys = t.events.map((e) => `${e.stage}:${e.origin}`);
    assert.equal(new Set(keys).size, keys.length);
  }
});

test("lambda call counts on the starting pipeline: filter on all six, map on one", () => {
  const t = m.trace(m.START_OPS, m.START_TERMINAL);
  assert.deepEqual(m.lambdaCalls(m.START_OPS, t).map((x) => x.calls), [6, 1]);
  assert.equal(t.result, "Optional[AL]");
  assert.deepEqual(t.barriers, [1]);
});

test("pipeline edits", () => {
  assert.deepEqual(m.moveOp(["filter", "map"], 0, 1), ["map", "filter"]);
  assert.deepEqual(m.moveOp(["filter", "map"], 0, -1), ["filter", "map"]);
  assert.deepEqual(m.removeOp(["filter", "map"], 0), ["map"]);
  let ops = [];
  for (let k = 0; k < 10; k++) ops = m.addOp(ops, "map");
  assert.equal(ops.length, m.MAX_OPS);
});

test("render is the finished figure with every control disabled", () => {
  const html = r.render();
  assert.match(html, /<figure class="stream-laziness-trace">/);
  assert.match(html, /Optional\[AL\]/);
  assert.ok(!/<(button|select)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
});
