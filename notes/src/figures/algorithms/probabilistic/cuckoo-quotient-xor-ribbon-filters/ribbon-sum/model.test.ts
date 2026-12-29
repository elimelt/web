import assert from "node:assert/strict";
import test from "node:test";
import { EARLIER, NEW, add, eliminate, settle, type Row } from "./model.ts";

const cellsOf = (r: Row) => r.uses.flatMap((u, i) => (u ? [r.start + i] : []));

test("the drawn sum has the cells that are in one row and not the other", () => {
  const sum = add(EARLIER, NEW)!;
  const [a, b] = [cellsOf(EARLIER), cellsOf(NEW)];
  assert.deepEqual(cellsOf(sum), [...a, ...b].filter((c) => a.includes(c) !== b.includes(c)).sort((x, y) => x - y));
  assert.deepEqual([sum.start, sum.bit], [5, 1]);
  assert.ok(sum.start + sum.uses.length <= EARLIER.start + EARLIER.uses.length);
});

test("rows never leave their run, and settling from the last cell back satisfies every key", () => {
  let seed = 7;
  const draw = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const RUN = 24, CELLS = 260, KEYS = 200;
  let built = 0;
  for (let trial = 0; trial < 40; trial++) {
    const keys = Array.from({ length: KEYS }, () => ({ start: draw(CELLS - RUN + 1), uses: Array.from({ length: RUN }, (_, i) => (i ? draw(2) : 1)), bit: draw(2) }));
    let own: Map<number, Row>;
    try { own = eliminate(keys); } catch { continue; }
    built++;
    const at = settle(own, CELLS);
    for (const k of keys) assert.equal(cellsOf(k).reduce((n, c) => n ^ at[c], 0), k.bit);
    for (const [c, r] of own) assert.ok(r.start === c && r.uses[0] === 1 && r.uses.length <= RUN);
  }
  assert.ok(built > 20);
});
