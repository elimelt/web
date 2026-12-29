import assert from "node:assert/strict";
import { test } from "node:test";
import { FRONTS, MEMS, chart, need, run, sumLoop, type Instr, type State } from "./model.ts";
import { COLS } from "./render.ts";
import ref from "./reference.json" with { type: "json" };

test("every start cycle agrees with the cycle-by-cycle reference", () => {
  for (const l of ref.loops) assert.deepEqual(run(sumLoop(l.place as State["place"]), l.front, l.mem), l.entered);
  for (const p of ref.programs) {
    const prog = p.prog.map(([kind, rd, srcs]) => ({ kind, rd, srcs }) as Instr);
    assert.deepEqual(run(prog, p.front, p.mem), p.entered);
  }
});

test("bubbles are ready minus (stage + distance), as the text says", () => {
  for (const place of [0, 1, 2] as const) {
    for (const front of FRONTS) {
      for (const mem of MEMS) {
        const c = chart({ place, front, mem });
        const d = place === 1 ? 2 : 1;
        assert.equal(need(c, "a3").bubbles, Math.max(0, front + 1 + mem + 1 - (front + 1 + d)));
        assert.equal(need(c, "address").bubbles, front + 2 - (1 + 1));
        assert.ok(c.rows[4].at.at(-1)! <= COLS);
        assert.equal(c.cycles, 4 + need(c, "a3").bubbles + need(c, "address").bubbles);
      }
    }
  }
});

test("the text's claims about the figure", () => {
  const b = (place: State["place"], front: number, mem: number) => {
    const c = chart({ place, front, mem });
    return [need(c, "a3").bubbles, need(c, "address").bubbles, c.cycles];
  };
  assert.deepEqual(b(2, 2, 1), [1, 2, 7]);
  assert.deepEqual(b(0, 2, 1), [1, 2, 7]);
  assert.deepEqual(b(1, 2, 1), [0, 2, 6]);
  assert.deepEqual(b(1, 2, 2), [1, 2, 7]);
  assert.deepEqual(b(1, 5, 1), [0, 5, 9]);
});
