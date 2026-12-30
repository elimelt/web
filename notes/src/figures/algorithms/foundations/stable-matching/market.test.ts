import assert from "node:assert/strict";
import { test } from "node:test";
import { LIE, LOOP, NINE, ask, begin, finish, handIn, matching, nextAsk, permutations, settle, stable, swap, unhappy, waiting, type Market, type Run } from "./market.ts";
import { AFTER_THREE } from "./ask/render.ts";
import { asks } from "./lie/render.ts";
import { START, cycle, ring as inTheRing } from "./settle/render.ts";

const key = (m: unknown) => JSON.stringify(m);

// Another way to see who is unhappy: score every pair that isn't together.
function unhappyByScore(k: Market, m: number[]): string[] {
  const out: string[] = [];
  for (let c = 0; c < m.length; c++)
    for (let s = 0; s < m.length; s++) {
      const place = (list: number[], x: number) => list.findIndex((y) => y === x);
      const c2 = m.findIndex((x) => x === s);
      if (place(k.companies[c], s) < place(k.companies[c], m[c]) && place(k.students[s], c) < place(k.students[s], c2)) out.push(`${c}${s}`);
    }
  return out;
}

const random = (() => {
  let x = 7;
  return (n: number) => ((x = (x * 48271) % 2147483647), x % n);
})();
const P4 = permutations(4);
const lists = () => Array.from({ length: 4 }, () => P4[random(24)]);

test("unhappy pairs", () => {
  assert.equal(new Set(P4.map(key)).size, 24);
  for (let i = 0; i < 300; i++) {
    const k = { companies: lists(), students: lists() };
    for (const m of P4) assert.deepEqual(unhappy(k, m).map((p) => p.join("")), unhappyByScore(k, m));
  }
});

test("the loop: every way of settling from the start ends in the same eight pairings", () => {
  const reach = (m: number[]) => {
    const seen = new Map([[key(m), m]]);
    for (const at of seen.values()) for (const p of unhappy(LOOP, at)) seen.set(key(settle(at, p)), settle(at, p));
    return [...seen.values()];
  };
  assert.deepEqual(unhappy(LOOP, START), [[2, 3], [3, 0], [3, 3]]);
  const all = reach(START);
  assert.equal(all.length, 16);
  assert.ok(all.every((m) => unhappy(LOOP, m).length));
  assert.equal(P4.filter((m) => reach(m).every((x) => unhappy(LOOP, x).length)).length, 16);
  const ring = all.filter((m) => reach(m).length === 8);
  assert.equal(ring.length, 8);
  assert.ok(ring.every((m) => unhappy(LOOP, m).length === 1));
  // Outside the ring the reader can go round as well, but every pairing there has a way in.
  const inRing = new Set(ring.map(key));
  const outside = all.filter((m) => !inRing.has(key(m)));
  assert.ok(outside.every((m) => unhappy(LOOP, m).some((p) => inRing.has(key(settle(m, p))))));
  assert.deepEqual(new Set(inTheRing(ring[0]).map(key)), inRing);
  assert.deepEqual(matching(finish(LOOP)), [0, 1, 2, 3]);
  assert.equal(finish(LOOP).asks, 4);
});

test("the cycle the figure opens in", () => {
  const w = cycle();
  assert.deepEqual([w.seen.length, w.at, w.again], [9, 1, true]);
  assert.deepEqual(new Set(inTheRing(w.seen[w.at]).map(key)), new Set(w.seen.slice(1).map(key)));
});

test("nine asks and five refusals in every order", () => {
  const ends = new Set<string>();
  const walk = (r: Run) => {
    const w = waiting(r);
    if (!w.length) ends.add(key([r.asks, matching(r), r.refused.map((p) => p.join("")).sort()]));
    for (const c of w) walk(ask(NINE, r, c));
  };
  walk(begin(NINE));
  assert.deepEqual([...ends], [key([9, [1, 3, 0, 2], ["00", "10", "11", "12", "31"]])]);
});

test("the state after three proposals", () => {
  assert.deepEqual(waiting(AFTER_THREE), [0, 3]);
  assert.deepEqual(waiting(AFTER_THREE).map((c) => nextAsk(NINE, AFTER_THREE, c)), [1, 1]);
  assert.deepEqual(AFTER_THREE.last, { company: 2, student: 0, other: 0, loser: 0 });
});

test("three stable matchings, the run at one end and the students' run at the other", () => {
  const s = stable(NINE);
  assert.deepEqual(s, [[1, 3, 0, 2], [1, 3, 2, 0], [2, 3, 1, 0]]);
  assert.deepEqual(matching(finish(NINE)), s[0]);
  assert.deepEqual(finish(swap(NINE)).holds, s[2]);
  const no = finish(NINE).refused;
  for (const m of s) assert.ok(!no.some(([c, x]) => m[c] === x));
  // Each company has the first name on its list that isn't crossed out.
  s[0].forEach((x, c) => assert.equal(NINE.companies[c].find((y) => !no.some(([a, b]) => a === c && b === y)), x));
});

test("same result as trying every pairing", () => {
  for (let i = 0; i < 400; i++) {
    const k = { companies: lists(), students: lists() };
    const all = stable(k);
    const r = finish(k, begin(k), (w) => w[random(w.length)]);
    assert.ok(all.some((m) => key(m) === key(matching(r))));
    assert.deepEqual(matching(r), matching(finish(k)));
    for (const m of all) {
      assert.ok(!r.refused.some(([c, s]) => m[c] === s));
      m.forEach((s, c) => assert.ok(k.companies[c].indexOf(matching(r)[c]) <= k.companies[c].indexOf(s)));
    }
  }
});

test("the asks listed under the lie", () => {
  assert.equal(asks([2, 0, 1]).length, 5);
  assert.deepEqual(asks([2, 1, 0]).map((a) => a.replace(/<\/?b>/g, "")), [
    "C1 proposes to S1",
    "C2 proposes to S1, who drops C1",
    "C1 proposes to S2",
    "C3 proposes to S2, who keeps C1",
    "C3 proposes to S1, who drops C2",
    "C2 proposes to S2, who keeps C1",
    "C2 proposes to S3",
  ]);
  for (const l of permutations(3)) assert.equal(asks(l).length, handIn(LIE, 0, l).asks);
});

test("each side has somebody whose lie leaves only its own favorite matching", () => {
  assert.deepEqual(stable({ ...LIE, students: [[2, 1, 0], ...LIE.students.slice(1)] }), [[1, 2, 0]]);
  assert.deepEqual(stable({ ...LIE, companies: [[0, 2, 1], ...LIE.companies.slice(1)] }), [[0, 2, 1]]);
});

test("the lie", () => {
  const got = Object.fromEntries(permutations(3).map((l) => [l.map((c) => c + 1).join(""), handIn(LIE, 0, l).holds[0]! + 1]));
  assert.deepEqual(got, { 312: 1, 123: 1, 132: 1, 213: 2, 231: 2, 321: 3 });
  assert.deepEqual(matching(handIn(LIE, 0, [2, 1, 0])), [1, 2, 0]);
  // The false list gets S1 the stable matching that students would find by asking.
  assert.deepEqual(finish(swap(LIE)).holds, [1, 2, 0]);
  assert.deepEqual(stable(LIE), [[0, 2, 1], [1, 2, 0]]);
});
