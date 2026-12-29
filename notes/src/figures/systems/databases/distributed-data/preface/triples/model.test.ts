import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { MACHINES, PER_MACHINE, PLACEMENTS, TRIPLES, groups, helpers, hit, holds, lost, perGroup, shared } from "./model.ts";
import { readout, score } from "./render.ts";

// check.py deals the pieces one by one and counts; it knows nothing of model.ts.
const script = join(dirname(fileURLToPath(import.meta.url)), "../../../../../../../content/systems/databases/distributed-data/preface-experiments/check.py");
const ref = JSON.parse(execFileSync("python3", ["-B", script], { encoding: "utf8", maxBuffer: 1e8 }));

const names = (xs: number[]) => xs.map((x) => MACHINES[x]).join("");

test("the 84 triples are all different", () => {
  assert.equal(new Set(TRIPLES.map(names)).size, 84);
});

test("pieces left with 0 to 3 copies agree for all 512 sets of machines under each rule", () => {
  for (const p of PLACEMENTS)
    for (let mask = 0; mask < 512; mask++) {
      const off = [...Array(9).keys()].filter((i) => (mask >> i) & 1);
      const left = [3, 2, 1, 0].map((gone) => hit(p, off, gone));
      assert.deepEqual(left, ref.figure[p].left[names(off)], `${p} ${names(off)}`);
    }
});

test("fatal triples, average loss and helpers agree", () => {
  for (const p of PLACEMENTS) {
    const losses = TRIPLES.map((t) => lost(p, t));
    assert.equal(losses.filter((n) => n > 0).length, ref.figure[p].fatal);
    assert.equal(ref.figure[p].fatal, groups(p).length);
    TRIPLES.forEach((_, i) => assert.equal(holds(p, i), losses[i] > 0));
    assert.equal(losses.reduce((a, b) => a + b) / 84, 6);
    assert.equal(ref.figure[p].mean, "6");
    for (let m = 0; m < 9; m++) assert.deepEqual(helpers(p, m).map((x) => MACHINES[x]), ref.figure[p].helpers[MACHINES[m]]);
  }
});

test("the helpers can split a lost machine's pieces as evenly as the figure says", () => {
  // Each piece can be read from two helpers. Switch pieces to the other one while that evens the load.
  for (const p of PLACEMENTS)
    for (let m = 0; m < 9; m++) {
      const load = new Map(helpers(p, m).map((h) => [h, 0]));
      const mine = groups(p).filter((t) => t.includes(m));
      const from: [number, number][] = []; // the helper each piece is read from, and its other choice
      for (let k = 0; k < perGroup(p); k++) for (const g of mine) from.push(g.filter((x) => x !== m) as [number, number]);
      for (const [a] of from) load.set(a, load.get(a)! + 1);
      for (let moved = true; moved; ) {
        moved = false;
        for (const q of from)
          if (load.get(q[0])! > load.get(q[1])! + 1) {
            load.set(q[0], load.get(q[0])! - 1);
            load.set(q[1], load.get(q[1])! + 1);
            q.reverse();
            moved = true;
          }
      }
      const total = [...load.values()].reduce((a, b) => a + b);
      assert.equal(total, PER_MACHINE);
      const most = Math.max(...load.values());
      const least = Math.min(...load.values());
      assert.ok(most - least <= 1, `${p} ${MACHINES[m]} ${[...load.values()]}`);
      assert.equal(shared(p, m, helpers(p, m)[0]) * load.size, 2 * PER_MACHINE);
    }
});

test("what the figure says in words", () => {
  assert.equal(readout("any", [0, 1, 5]), "<b>A, B and F are off. 6 pieces are lost.</b>");
  assert.equal(readout("row", [0, 1, 5]), "<b>A, B and F are off. Nothing is lost.</b> 168 pieces are down to one copy.");
  assert.equal(lost("row", [0, 1, 2]), 168);
  assert.equal(lost("line", [0, 1, 2]), 42);
  assert.equal(lost("rack", [0, 1, 2]), 0);
  assert.equal(helpers("rack", 0).length, 6);
  for (const [p, n] of [["row", 84], ["rack", 28], ["line", 21], ["any", 21]] as const) assert.match(readout(p, [0]), new RegExp(`read ${n} from each`));
  assert.match(score("row"), /3 of the 84/);
});

test("the numbers in the note", () => {
  const l = ref.large;
  assert.ok(ref.checked >= 30);
  assert.deepEqual(ref.printed, ["10,000,000", "99.99%", "1,500,000", "74.20%", "5,000", "0.45%", "1,000", "0.09%"]);
  assert.ok(l.every_pair_simulated > 0.72 && l.every_pair_simulated < 0.76);
  assert.equal(l.copies_per_machine, 10_000);
  assert.equal(l.groups, 1000);
  assert.equal(l.pieces_per_group, 10_000);
  assert.equal(Math.round(l.mean_lost), 9);
  assert.ok(l.five_shuffles_at_most < 0.005);
  assert.equal(l.groups_for_every_pair, 1_499_500);
  assert.ok(l.mean_groups_lost_with_every_pair > 1);
  const often = ref.one_at_a_time;
  for (const n of often.any) assert.equal(Math.round(n * 10) / 10, 7);
  assert.deepEqual(often.row.map(Math.round), [4, 7]); // the note gives the second: a helper that is off sends nothing
  assert.ok(Math.abs(often.row[1] / often.any[1] - 1) < 0.01); // three rows are no better than all 84
  assert.ok(ref.place.helpers > 9.5 && ref.place.helpers <= 10);
  assert.equal(Math.round(ref.place.any_three_in_one_rack / 100), 16);
  assert.equal(Math.round(l.one_in / 100) * 100, 1100);
});
