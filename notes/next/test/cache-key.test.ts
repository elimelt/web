import assert from "node:assert/strict";
import { test } from "node:test";
import { KeyError, compile } from "../src/figures/cache-key/expr.ts";
import { NAMES, PRESETS, RIGHT, Server, TRIED, breakKey, keyFunction } from "../src/figures/cache-key/model.ts";
import opening from "../src/figures/cache-key/opening.json" with { type: "json" };
import { BEST } from "../src/figures/cache-key/render.ts";
import { model } from "./helpers.ts";

const server = new Server(model);
const states = (key: string) => server.answer(key).rows.map((r) => r.blocks.map((b) => b.state[0]).join(""));

test("the opening state is what the model computes", () => {
  assert.equal(PRESETS[0], "block");
  assert.deepEqual(JSON.parse(JSON.stringify(server.answer("block"))), opening);
});

test("only a key with the whole history never clashes", () => {
  for (const key of ["block", "len(before), block", "before[-1:], block", "before[-2:], block", "before[:1], block", "sorted(before), block", "user, block", "len(block)", "before"]) {
    assert.ok(server.answer(key).clash, `${key} should be caught`);
  }
  for (const key of [RIGHT, "hash(before), block", "before + [block]", "before, block, user"]) assert.equal(server.answer(key).clash, null, key);
});

test("a right key reuses each prompt's longest shared run of blocks and answers as if uncached", () => {
  const r = server.answer(RIGHT);
  assert.deepEqual(states(RIGHT), ["cccc", "ccc", "rccc", "rrrc"]);
  assert.equal(r.reused, BEST);
  for (const row of r.rows) assert.equal(row.got, row.want);
  assert.deepEqual(server.answer("before, block, user").reused, 1);
});

test("a wrong key gives Ben the answer to Ana's prompt", () => {
  for (const key of ["block", "len(before), block"]) {
    const [ana, , ben] = server.answer(key).rows;
    assert.deepEqual([ana.got, ben.got, ben.want], ["sad", "sad", "happy"]);
    assert.deepEqual(states(key)[2], "rwwc");
  }
});

test("one block of history gives Cy numbers from Ben's prompt", () => {
  const r = server.answer("before[-1:], block");
  assert.equal(r.added, -1);
  assert.deepEqual(states("before[-1:], block")[3], "rrwc");
});

test("a name that survives the four prompts is broken by ones the page adds", () => {
  for (const key of ["user, block", "before[-2:], block", "sorted(before), block"]) {
    const r = server.answer(key);
    assert.equal(r.added, 4, key);
    assert.ok(r.clash!.row >= r.added, key);
  }
});

test("the search covers the number of histories the figure states", () => {
  let tried = 0;
  assert.equal(breakKey(() => String(tried++)), null);
  assert.equal(tried, TRIED);
  assert.equal(breakKey(keyFunction(RIGHT)), null);
});

test("the expression language agrees with Python", () => {
  const env = { before: ["a", "b", "c"], block: "d d", user: "u", };
  const cases: [string, unknown][] = [
    ["before[-1:], block", [["c"], "d d"]],
    ["before[1]", "b"],
    ["before[:-1]", ["a", "b"]],
    ["len(before) + 1", 4],
    ["(block)", "d d"],
    ["(block,)", ["d d"]],
    ["before + [block]", ["a", "b", "c", "d d"]],
    ["block[:1] + 'x'", "dx"],
    ["len(before) - 1, -1", [2, -1]],
    ["max([1, len(before)])", 3],
  ];
  for (const [source, want] of cases) assert.deepEqual(compile(source, NAMES)(env), want, source);
  for (const bad of ["", "block block", "import os", "foo", "before[", "print(block)", "block.x", "constructor(block)"]) assert.throws(() => compile(bad, NAMES)(env), KeyError, bad);
});
