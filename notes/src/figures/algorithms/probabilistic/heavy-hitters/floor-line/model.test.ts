import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { makeStates } from "./make-states.ts";
import { FEWEST, MOST, SHARE, report, type States } from "./model.ts";
import { TOP, barsHtml, listedHtml, sayHtml } from "./render.ts";

const states = JSON.parse(readFileSync(new URL("states.json", import.meta.url), "utf8")) as States;
const reference = readFileSync(new URL("../../../../../../content/algorithms/probabilistic/heavy-hitter-experiments/check_floor.txt", import.meta.url), "utf8").split("\n");

test("states.json is what the stream gives", () => assert.deepEqual(states, makeStates()));

test("floor and counts match the Python run at every size", () => {
  const rows = reference.filter((l) => /^\d/.test(l)).map((l) => l.split(" ").map(Number)).filter(([m]) => m <= MOST);
  assert.equal(rows.length, MOST - FEWEST + 1);
  for (const [m, floor, listed, certain, found] of rows) {
    assert.deepEqual(report(states.sizes[m], SHARE * states.views), { floor, listed, certain, found });
    assert.equal(states.sizes[m].reduce((s, [n]) => s + n, 0), states.views);
    assert.ok(floor <= states.views / m);
  }
});

test("the numbers in the text", () => {
  const at = (m: number) => report(states.sizes[m], SHARE * states.views);
  assert.deepEqual(at(36), { floor: 2868, listed: 36, certain: 2, found: 5 });
  assert.deepEqual(at(64), { floor: 1551, listed: 64, certain: 4, found: 7 });
  assert.deepEqual(at(67), { floor: 1476, listed: 67, certain: 5, found: 7 });
  assert.deepEqual(at(68), { floor: 1453, listed: 11, certain: 5, found: 7 });
  assert.deepEqual(at(73), { floor: 1342, listed: 7, certain: 7, found: 7 });
  assert.deepEqual(at(100), { floor: 936, listed: 7, certain: 7, found: 7 });
  assert.equal(states.heavy, 7);
  for (const rows of Object.values(states.sizes)) assert.equal(rows.filter(([n]) => n > TOP).length, 2);
  assert.ok(states.sizes[FEWEST].at(-1)![0] < TOP);
  assert.match(listedHtml(states, 68), /width:11%.*11 listed/);
  assert.match(sayHtml(states, 64), /64 counters list 64 pages/);
  assert.match(sayHtml(states, 67), /stands at 1,476, above the line/);
  assert.match(sayHtml(states, 68), /list 11 pages.*stands at 1,453, below the line/);
  assert.equal(barsHtml(states, MOST).match(/<i/g)!.length, MOST);
});
