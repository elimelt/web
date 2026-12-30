import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { allOrders, clean, finished, isWrong, NEW, OLD, play, PROGRAMS, ready, start, type Program } from "./model.ts";
import { code } from "./render.ts";

const root = new URL("../../../../../../../", import.meta.url);
const python = JSON.parse(readFileSync(new URL("content/systems/distributed-systems/replication-and-consistency/distributed-cache-coherence-experiments/orders.json", root), "utf8"));
const pagePy = readFileSync(new URL("content/systems/distributed-systems/replication-and-consistency/distributed-cache-coherence-experiments/page.py", root), "utf8");
const programs = Object.keys(PROGRAMS) as Program[];

test("every order ends as the Python programs end", () => {
  for (const p of programs) {
    const ends = Object.fromEntries(allOrders(p).map((o) => [o, play(p, o).cache]));
    assert.deepEqual(ends, python[p].cached, p);
    assert.deepEqual(allOrders(p).filter((o) => isWrong(p, o)).sort(), python[p].which, p);
  }
});

test("the counts the text gives", () => {
  const count = (p: Program) => [allOrders(p).length, allOrders(p).filter((o) => isWrong(p, o)).length];
  assert.deepEqual(programs.map(count), [[10, 1], [10, 6], [10, 0], [40, 2], [20, 0]]);
  assert.deepEqual([python["two shops that set"].orders, python["two shops that set"].wrong], [6, 2]);
  assert.equal(python["token, two pages, two shops"].wrong, 0);
});

test("with tokens and one database, an old price outlives the shop's program in no order, whenever it is read", () => {
  for (const o of allOrders("token")) {
    for (let n = 0; n <= o.length; n++) {
      const s = play("token", o.slice(0, n));
      if (o.slice(0, n).includes("D")) assert.notEqual(s.cache, OLD, o.slice(0, n));
    }
  }
});

test("orders from outside are cut where they stop making sense", () => {
  assert.equal(clean("plain", "GRWDS"), "GRWDS");
  assert.equal(clean("plain", "GGR"), "G");
  assert.equal(clean("replica", "CWD"), "");
  assert.equal(clean("plain", "xyz"), "");
  assert.deepEqual(ready("plain", ""), ["G", "W"]);
  assert.ok(finished("token", "GRWDS"));
  assert.ok(play("token", "GRWDS").refused);
  assert.equal(start("plain").db, OLD);
  assert.equal(play("plain", "WD").db, NEW);
});

test("the page with tokens is the program that orders.py runs", () => {
  const lines = code("token")[0][2].map(([, text]) => text);
  assert.equal(`${lines.join("\n")}\n`, pagePy);
});
