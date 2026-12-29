import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { boxes, clash } from "./boxes.ts";
import { OPENING, PLACES, SIZE, type Group, add, best, needed, parse, place, remove, rtt, size, through, write } from "./model.ts";
import { circleLabel, render, spots } from "./render.ts";

/** The definition: over every set of followers that makes a majority with the leader, the least time of its slowest member. */
function brute(g: Group, leader: number, lost: number): number | null {
  if (leader === lost || !g.count[leader]) return null;
  const members = g.count.flatMap((n, p) => Array<number>(n).fill(p));
  const own = members.indexOf(leader);
  let least: number | null = null;
  for (let set = 0; set < 1 << members.length; set++) {
    if (!(set & (1 << own))) continue;
    const inSet = members.filter((_, i) => set & (1 << i));
    if (2 * inSet.length <= members.length || inSet.includes(lost)) continue;
    const slowest = Math.max(0, ...members.map((p, i) => (set & (1 << i) && i !== own ? rtt(leader, p) : 0)));
    if (least === null || slowest < least) least = slowest;
  }
  return least;
}

let seed = 1;
const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
const some = (): Group => {
  const count = PLACES.map(() => 0);
  const n = 1 + pick(7);
  for (let i = 0; i < n; i++) count[pick(pick(2) ? 12 : 4)] += 1;
  return { count, leader: count.findIndex((c) => c > 0), client: pick(12) };
};

test("the k-th nearest follower is the best majority, by brute force", () => {
  for (let i = 0; i < 1500; i++) {
    const g = some();
    const lost = pick(13) - 1;
    for (let p = 0; p < PLACES.length; p++) assert.equal(through(g, p, lost)?.toMajority ?? null, brute(g, p, lost));
  }
});

test("surviving the loss of any one region means every write leaves the leader's region", () => {
  for (let i = 0; i < 4000; i++) {
    const g = some();
    if (PLACES.some((_, p) => g.count[p] && !write(g, p))) continue;
    if (size(g) < 2) continue;
    const others = PLACES.map((_, p) => p).filter((p) => p !== g.leader);
    assert.ok(write(g)!.toMajority >= Math.min(...others.map((p) => rtt(g.leader, p))));
  }
});

test("19 ms is the least for Virginia among groups of up to 7 that survive any one region", () => {
  let least = Infinity;
  const go = (count: number[], from: number, left: number) => {
    if (left === 0) {
      const g = { count, leader: 0, client: place("Virginia") };
      if (PLACES.every((_, p) => !count[p] || best(g, p))) least = Math.min(least, best(g)!.total);
      return;
    }
    for (let p = from; p < PLACES.length; p++) go(count.map((n, i) => n + Number(i === p)), p, left - 1);
  };
  for (const n of [2, 3, 4, 5, 6, 7]) go(PLACES.map(() => 0), 0, n);
  assert.equal(least, 19);
});

test("numbers the note prints", () => {
  const [tokyo, ireland] = [place("Tokyo"), place("Ireland")];
  assert.equal(Math.max(rtt(tokyo, ireland), rtt(ireland, tokyo)), 227);
  const v = (text: string, lost?: string) => write(parse(text), lost ? place(lost) : -1);
  assert.equal(v(OPENING)!.total, 2);
  assert.equal(v(OPENING, "Virginia"), null);
  const three = "Virginia, Toronto, Iowa; leader Virginia; from Virginia";
  assert.equal(v(three)!.toMajority, 18);
  assert.equal(v(three, "Toronto")!.toMajority, 28);
  assert.equal(v("Virginia, Toronto, Iowa, Ireland; leader Virginia; from Virginia")!.toMajority, 28);
  assert.equal(v("Virginia, Toronto, Iowa, Ireland, Tokyo; leader Virginia; from Virginia")!.toMajority, 28);
  // Losing Toronto costs a group of four or five more than a group of three.
  assert.equal(v("Virginia, Toronto, Iowa, Ireland; leader Virginia; from Virginia", "Toronto")!.total, 72);
  assert.equal(v("Virginia, Toronto, Iowa, Ireland, Tokyo; leader Virginia; from Virginia", "Toronto")!.total, 72);
  const book = "Iowa 2, Virginia, Netherlands 2;";
  assert.deepEqual([v(`${book} leader Virginia; from Netherlands`)!.toLeader, v(`${book} leader Virginia; from Netherlands`)!.toMajority], [85, 28]);
  assert.deepEqual([v(`${book} leader Netherlands; from Netherlands`)!.toLeader, v(`${book} leader Netherlands; from Netherlands`)!.toMajority], [1, 85]);
  assert.equal(v(`${book} leader Netherlands; from Netherlands`, "Virginia")!.toMajority, 108);
});

test("the model against etcd: every measured median write is the k-th round trip plus 1.1 to 2.2 ms", () => {
  const dir = new URL("../../../../../../../content/systems/distributed-systems/consensus-and-commit/managing-critical-state-experiments/", import.meta.url);
  const { points } = JSON.parse(readFileSync(new URL("figure-data.json", dir), "utf8"));
  let seen = 0;
  for (const [key, m] of Object.entries<{ p50: number }>(points)) {
    const [far, down, op, via] = key.split("|");
    if (op !== "put") continue;
    const all = far.split(",").map(Number);
    const off = down ? down.split(",").map(Number) : [];
    const up = all.filter((_, i) => !off.includes(i + 1)).sort((a, b) => a - b);
    const wait = up[needed(all.length + 1) - 1] + (Number(via) ? all[Number(via) - 1] : 0);
    assert.ok(m.p50 - wait > 1.1 && m.p50 - wait < 2.2, `${key}: ${m.p50} for ${wait}`);
    seen += 1;
  }
  assert.equal(seen, 13);
});

test("add, remove and parse", () => {
  const g = parse(OPENING);
  assert.equal(size(add(g, 0)), 4);
  let full = g;
  for (let i = 0; i < 20; i++) full = add(full, i % 12);
  assert.equal(size(full), 7);
  let one = g;
  for (let i = 0; i < 9; i++) one = remove(one, place("Virginia"));
  assert.equal(size(one), 1);
  assert.equal(one.leader, place("Iowa"));
});

test("nothing overlaps on the map, whoever leads", () => {
  PLACES.forEach((name, leader) => {
    const all = boxes(leader, spots(leader));
    all.forEach((a, i) => {
      assert.ok(a.x0 >= 0 && a.x1 <= SIZE && a.y0 >= 0 && a.y1 <= SIZE, `${name}: ${JSON.stringify(a)}`);
      for (const b of all.slice(0, i)) assert.equal(clash(a, b), 0, `${name}: ${a.of} and ${b.of}`);
    });
  });
});

test("the label on the circle stays clear of the places", () => {
  let bad = 0;
  PLACES.forEach((_, leader) => PLACES.forEach((_, p) => {
    const { box } = circleLabel(leader, rtt(leader, p));
    const hit = boxes(leader, spots(leader)).reduce((s, b) => s + clash(b, box), 0);
    if (hit) { bad += 1; console.log(PLACES[leader], PLACES[p], hit.toFixed(1)); }
  }));
  assert.equal(bad, 0);
});

test("the opening markup is whole", () => {
  assert.match(render(), /A write takes <b>2 ms<\/b>/);
  assert.match(render(), /no writes/);
});
