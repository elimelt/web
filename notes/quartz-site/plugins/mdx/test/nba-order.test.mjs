// Checks the blocking/nonblocking model against a separate Python event
// scheduler (nba-order.gen.py, output committed as the fixture) over all 48
// orders and operator choices, checks the circuit description against the
// traces, and checks the build-time markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/nba-order/model.ts");
const r = await load("components/nba-order/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./nba-order.fixture.json", import.meta.url), "utf8"));

test("traces and flip-flop inputs match the reference for all 48 blocks", () => {
  assert.equal(fixture.length, 48);
  for (const row of fixture) {
    const cfg = { order: [...row.order].map(Number), ops: row.ops.split(",") };
    const tr = m.trace(cfg).map((t) => t.q1 + t.q2 + t.q3);
    assert.deepEqual(tr, row.trace, `${row.order} ${row.ops}`);
    const src = m.sources(cfg);
    assert.deepEqual([src.q1, src.q2, src.q3], row.src);
  }
});

test("with <= in every line all six orders give the shift register; with = only the reversed order does", () => {
  assert.equal(m.goodOrders(["<=", "<=", "<="]), 6);
  assert.equal(m.goodOrders(["=", "=", "="]), 1);
  assert.ok(m.isShiftRegister(m.sources({ order: [2, 1, 0], ops: ["=", "=", "="] })));
  const shift = fixture.filter((f) => f.order === "012" && f.ops === "<=,<=,<=")[0].trace;
  assert.deepEqual(shift, ["1xx", "01x", "101", "110"]);
});

test("the depth of the circuit equals the edge at which q3 first becomes known", () => {
  for (const row of fixture) {
    const cfg = { order: [...row.order].map(Number), ops: row.ops.split(",") };
    const first = row.trace.findIndex((t) => t[2] !== "x") + 1;
    assert.equal(m.depth(m.sources(cfg)), first);
  }
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="nba"/);
  const buttons = html.match(/<button[^>]*>/g);
  assert.equal(buttons.length, 6);
  for (const b of buttons) assert.match(b, /disabled/);
  assert.match(html, /1 of the 6/);
  assert.match(r.render({ ops: "<=,<=,<=" }), /6 of the 6/);
  assert.match(r.render({ order: "210" }), /shift register, so/);
});
