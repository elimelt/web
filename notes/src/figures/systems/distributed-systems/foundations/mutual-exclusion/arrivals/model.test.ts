import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./arrivals.json" with { type: "json" };
import { PAIRS, START, VOTERS, flip, plain, withTakingBack, type Arrivals, type Name } from "./model.ts";

test("plain voting ends as in the replays of the Python program, in all 64 orders", () => {
  assert.equal(new Set(data.rows.map((r) => r.first)).size, 64);
  const ends = [0, 0, 0, 0];
  for (const r of data.rows) {
    const o = plain(r.first.split("") as Name[]);
    assert.equal(o.wrote.join(""), r.plain);
    assert.equal(o.wrote.length + o.stuck.length, 3);
    ends[o.wrote.length]++;
  }
  assert.deepEqual(ends, [52, 6, 0, 6]);
});

test("the opening order is a circle, and two flips give A every vote", () => {
  assert.deepEqual(plain(START).stuck.map((s) => [s.name, s.votes, s.on.join("")]), [["A", 3, "C"], ["B", 3, "A"], ["C", 3, "B"]]);
  const first = [2, 6].reduce<Arrivals>((a, v) => flip(a, VOTERS.indexOf(v)), START);
  assert.deepEqual(plain(first).wrote, ["A", "B", "C"]);
});

test("with votes taken back everyone writes, for 42 to 50 messages", () => {
  const m = data.rows.map((r) => withTakingBack(r.first.split("") as Name[]));
  assert.ok(m.every((o) => o.wrote.length === 3));
  assert.equal(Math.min(...m.map((o) => o.messages)), 42);
  assert.equal(Math.max(...m.map((o) => o.messages)), 50);
  assert.ok(m.every((o) => o.messages === 42 + 2 * o.back.length));
  assert.ok(PAIRS.every((p) => p.length === 2));
});
