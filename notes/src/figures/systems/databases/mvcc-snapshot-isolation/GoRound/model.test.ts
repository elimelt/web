import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { answers, arrows, explained, move, orders, ROUND, START } from "./model.ts";

const raw = new URL("../../../../../../content/systems/databases/mvcc-experiments/circle.json", import.meta.url);
const server: { order: string; withdrawal: number; report: number; same_as: string[]; fails: string }[] = JSON.parse(readFileSync(raw, "utf8")).orders;

test("the arrows allow an order exactly when running one at a time gives the server's result", () => {
  assert.equal(server.length, 90);
  for (const o of server) {
    const e = explained(o.order);
    if (e) assert.ok(o.same_as.includes(e.join("")), o.order);
    else assert.deepEqual(o.same_as, [], o.order);
    assert.deepEqual(answers(o.order), { withdrawal: o.withdrawal, report: o.report, fails: o.fails });
  }
});

test("every circle has two misses in a row, and the last of the three commits first", () => {
  const round = orders.filter((o) => !explained(o));
  assert.equal(round.length, 4);
  for (const o of round) {
    const miss = arrows(o).filter((a) => a.missed);
    assert.deepEqual(miss.map((a) => a.from + a.to), ["RW", "WD"]);
    assert.equal(o.match(/[a-z]/)![0], "d");
    assert.equal(answers(o).fails, "W");
  }
});

test("the server fails the withdrawal in six orders that are harmless", () => {
  const extra = orders.filter((o) => explained(o) && answers(o).fails);
  assert.equal(extra.length, 6);
  for (const o of extra) assert.deepEqual([answers(o).report, explained(o)!.join("")], [120, "RWD"]);
  assert.equal(answers("WDRrdw").fails, "");
});

test("one move from the start makes the circle", () => {
  assert.ok(explained(START));
  assert.equal(move(START, "R", 3), ROUND);
  assert.equal(explained(ROUND), null);
});

test("any move gives one of the recorded orders", () => {
  for (const o of orders) for (const e of o) for (let i = -1; i < 7; i++) assert.ok(orders.includes(move(o, e, i)));
});
