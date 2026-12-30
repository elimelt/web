import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ALL, PIPES, START, cutFound, largest, press } from "./model.ts";
import { cut } from "./render.ts";

const read = (name: string) => readFileSync(new URL(`../../../../../../content/algorithms/optimization/linear-programming-experiments/${name}`, import.meta.url), "utf8");
const printed = read("max_flow_lp.txt");

test("the drawing shows what the program printed", () => {
  const lines = PIPES.map(([u, w, flow, room, price]) => `${u}->${w}  ${flow} of ${room}  price ${price}`);
  assert.equal(["flow 9", ...lines, ""].join("\n"), printed);
});

test("the priced pipes are the smallest cut, and the only one that small", () => {
  const cuts = [];
  for (let k = 0; k < 16; k++) {
    const near = new Set(["s", ..."abcd"].filter((_, i) => i === 0 || (k >> (i - 1)) & 1));
    const across = PIPES.filter(([u, w]) => near.has(u) && !near.has(w));
    cuts.push({ size: across.reduce((s, p) => s + p[3], 0), across });
  }
  cuts.sort((a, b) => a.size - b.size);
  assert.equal(cuts[0].size, 9);
  assert.ok(cuts[1].size > 9);
  assert.deepEqual(cuts[0].across, PIPES.filter((p) => p[4] === 1));
});

test("widening a pipe gives HiGHS's largest flow, and the gain is its price", () => {
  const { flow, widened } = JSON.parse(read("reference.json"));
  assert.equal(flow[0], `flow ${largest(-1).total}`);
  assert.equal(widened.length, PIPES.length);
  PIPES.forEach((p, i) => {
    assert.equal(largest(i).total, widened[i]);
    assert.equal(largest(i).total - largest(-1).total, p[4]);
  });
});

test("every flow drawn fits its pipes and loses nothing at a junction", () => {
  for (let i = -1; i < PIPES.length; i++) {
    const { flow, room, total } = largest(i);
    assert.ok(flow.every((x, k) => x >= 0 && x <= room[k]));
    for (const v of "abcd") assert.equal(PIPES.reduce((sum, [u, w], k) => sum + (u === v ? flow[k] : 0) - (w === v ? flow[k] : 0), 0), 0);
    assert.equal(PIPES.reduce((sum, [, w], k) => sum + (w === "t" ? flow[k] : 0), 0), total);
  }
});

test("a second press takes the width back but keeps the price", () => {
  const once = press(START, 3), twice = press(once, 3);
  assert.deepEqual([once.wide, twice.wide, twice.tried], [3, -1, [3]]);
  assert.ok(!cutFound(once) && cutFound(press(once, 4)) && cutFound(ALL) && !cutFound(START));
});

test("the cut is as large as the flow, also with a pipe widened", () => {
  assert.match(cut(ALL), /cut: 9</);
  for (const i of PIPES.keys()) {
    const s = press(ALL, i), { room, total } = largest(s.wide);
    assert.equal(room.reduce((sum, r, j) => sum + (PIPES[j][4] ? r : 0), 0), 9 + PIPES[i][4]);
    assert.equal(total, 9 + PIPES[i][4]);
    assert.ok(cut(s).includes(`cut: ${total}<`));
  }
});
