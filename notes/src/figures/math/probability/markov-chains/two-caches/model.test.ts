import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DISTANCE } from "./distance.ts";
import { KEYS, LAST, ROOM, apart, begin, chances, opening, pick, request, some, uniform, START, type Pair } from "./model.ts";
import { render, view } from "./render.ts";

const reference = JSON.parse(readFileSync(new URL("../../../../../../content/math/probability/markov-chains-experiments/caches.json", import.meta.url), "utf8"));
const near = (a: number, b: number, tolerance: number, what = "") => assert.ok(Math.abs(a - b) < tolerance, `${what} ${a} is not ${b}`);
const rooms = Array.from({ length: ROOM.max }, (_, i) => i + 1);

test("both curves are those of caches.py, and the distance never passes the chance", () => {
  for (const room of rooms) for (const skewed of [false, true]) {
    const want = reference[skewed ? "skewed" : "alike"][room];
    const still = apart({ room, skewed });
    const distance = DISTANCE[skewed ? "skewed" : "alike"][room - 1];
    for (let t = 0; t <= LAST; t++) {
      near(still[t], want.apart[t], 6e-5, `apart ${room} ${skewed} ${t}`);
      near(distance[t] ?? 0, want.other[t], 6e-4, `distance ${room} ${skewed} ${t}`);
      assert.ok((distance[t] ?? 0) <= still[t] + 6e-4);
    }
  }
});

test("the two caches become equal exactly when as many different keys have come as fit", () => {
  const u = uniform(7);
  for (let run = 0; run < 4000; run++) {
    const room = rooms[run % rooms.length];
    const p = chances(run % 2 === 1);
    let pair: Pair = begin(room);
    while (!pair.met) {
      assert.ok(new Set(pair.requests).size < room);
      pair = request(pair, pick(p, u()), room);
    }
    assert.equal(new Set(pair.requests).size, room);
    for (let i = 0; i < 5; i++) pair = request(pair, pick(p, u()), room);
    assert.deepEqual(pair.first, pair.second);
  }
});

test("how long simulated pairs take fits the curve", () => {
  const u = uniform(9);
  const runs = 20000;
  for (const [room, skewed] of [[4, false], [7, true]] as const) {
    const still = apart({ room, skewed });
    const met = Array.from({ length: runs }, () => {
      let pair = begin(room);
      while (!pair.met) pair = request(pair, pick(chances(skewed), u()), room);
      return pair.met;
    });
    for (const t of [5, 10, 20]) near(met.filter((m) => m > t).length / runs, still[t], 0.016, `room ${room} after ${t}`);
  }
});

test("the page opens on a pair that isn't equal yet, and every state draws", () => {
  assert.equal(opening().met, undefined);
  const late = some({ room: 7, skewed: true }, 19);
  assert.equal(late.met, undefined);
  assert.match(view({ room: 7, skewed: true }, late).read, /After 19 random requests, 51% of such pairs still differ/);
  assert.match(render(), /3 different keys so far, room for 4/);
  for (const room of rooms) for (const skewed of [false, true]) {
    let pair = begin(room);
    for (let i = 0; i < 60; i++) {
      assert.doesNotMatch(Object.values(view({ room, skewed }, pair)).join(" "), /NaN|undefined|Infinity/);
      pair = request(pair, i % KEYS.length, room);
    }
  }
  assert.equal(START.room, 4);
});
