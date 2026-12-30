import assert from "node:assert/strict";
import { test } from "node:test";
import { EDGES, EVENTS, MESSAGES, START, machineOf, ranked, reach, slide, stamp, type Pos } from "./model.ts";

const ids = EVENTS.map((e) => e.id);

// Happened-before again, as a matrix closed by Warshall's algorithm from the paper's three rules.
const hb: Record<string, Record<string, boolean>> = Object.fromEntries(ids.map((x) => [x, Object.fromEntries(ids.map((y) => [y, false]))]));
EVENTS.forEach((x, i) => EVENTS.forEach((y, j) => { if (x.p === y.p && i < j) hb[x.id][y.id] = true; }));
for (const [s, r] of MESSAGES) hb[s][r] = true;
for (const k of ids) for (const x of ids) for (const y of ids) if (hb[x][k] && hb[k][y]) hb[x][y] = true;

const holds = (pos: Pos) => EDGES.every((e) => pos[e.to] - pos[e.from] >= e.gap - 1e-9) && ids.every((x) => pos[x] >= -1e-9 && pos[x] <= 1 + 1e-9);
let seed = 7;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

test("reach is happened-before", () => {
  for (const x of ids) for (const y of ids) {
    assert.equal(reach(x).has(y), hb[x][y]);
    assert.equal(reach(y, true).has(x), hb[x][y]);
  }
});

test("a slide moves only what comes after, or only what comes before", () => {
  let pos = START;
  assert.ok(holds(pos));
  for (let k = 0; k < 20000; k++) {
    const id = ids[Math.floor(rnd() * ids.length)];
    const next = slide(pos, id, rnd() * 1.4 - 0.2);
    assert.ok(holds(next), JSON.stringify([id, pos, next]));
    for (const x of ids) if (x !== id && Math.abs(next[x] - pos[x]) > 1e-9) {
      assert.ok(next[id] > pos[id] ? hb[id][x] && next[x] > pos[x] : hb[x][id] && next[x] < pos[x], `${id} moved ${x}`);
    }
    pos = next;
  }
});

test("a held event goes where it is taken, up to what the longest chains leave", () => {
  const longest = (id: string, back: boolean): number => {
    const ways = EDGES.filter((e) => (back ? e.to : e.from) === id).map((e) => e.gap + longest(back ? e.from : e.to, back));
    return ways.length ? Math.max(...ways) : 0;
  };
  for (const id of ids) for (const x of [-1, 0, 0.1, 0.3, 0.5, 0.7, 0.9, 1, 2]) {
    const want = Math.min(1 - longest(id, false), Math.max(longest(id, true), x));
    assert.ok(Math.abs(slide(START, id, x)[id] - want) < 1e-9, `${id} to ${x}`);
  }
});

test("two events can be put either way round exactly when neither happened before the other", () => {
  for (const x of ids) for (const y of ids) if (x !== y) {
    const right = slide(START, x, 2);
    const both = slide(right, y, -1);
    assert.equal(both[x] > both[y] + 1e-9, !hb[x][y], `${x} right of ${y}`);
  }
});

const orders = (): string[][] => {
  const out: string[][] = [];
  const go = (done: string[]) => {
    if (done.length === ids.length) out.push(done);
    else for (const x of ids) if (!done.includes(x) && ids.every((y) => !hb[y][x] || done.includes(y))) go([...done, x]);
  };
  go([]);
  return out;
};

test("the numbers", () => {
  // The run of the first version of this note, with event i added to P1.
  assert.deepEqual(stamp(), { a: 1, b: 2, c: 3, e: 4, f: 5, d: 1, g: 6, h: 7, i: 3 });
  const order = ranked(stamp());
  assert.equal(order.join(""), "adbicefgh");
  const all = orders();
  assert.equal(all.length, 40);
  assert.ok(all.some((o) => o.join() === order.join()), "one of the orders that agree with the messages");
});

test("an order can be wrong only about a message without its number", () => {
  const receipts = MESSAGES.map(([, r]) => r);
  for (const bare of [[], ["c"], ["g"], receipts]) {
    const order = ranked(stamp(new Set(bare)));
    for (const [s, r] of MESSAGES) assert.equal(order.indexOf(s) < order.indexOf(r), !bare.includes(r));
    for (const x of ids) for (const y of ids) if (machineOf(x) === machineOf(y) && hb[x][y]) assert.ok(order.indexOf(x) < order.indexOf(y));
  }
  assert.equal(stamp(new Set(["c"])).c, 1);
  assert.equal(ranked(stamp(new Set(["c"]))).join(""), "acdbeifgh");
});
