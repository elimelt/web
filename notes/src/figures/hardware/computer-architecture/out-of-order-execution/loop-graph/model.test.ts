import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { LOOPS, MISS, program, run, type Loop, type Op, type Rule } from "./model.ts";

const ref = JSON.parse(readFileSync(new URL("../../../../../../content/hardware/computer-architecture/ooo-lab/three_orders.json", import.meta.url), "utf8"));
const LAT: Record<string, number> = { ld: 2, add: 1, sub: 1, addi: 1, mul: 3 };
const TWO = ["add", "sub", "mul"];
type Ref = { op: string; rd: number; rs1: number; rs2?: number; miss?: boolean };
const convert = (p: Ref): Op => ({ text: p.op, writes: p.rd, reads: TWO.includes(p.op) ? [p.rs1, p.rs2 ?? 0] : [p.rs1], cycles: p.op === "ld" && p.miss ? 10 : LAT[p.op] });
const flat = (r: ReturnType<typeof run>) => ({ cycles: r.cycles, enter: r.lives.map((l) => l.enter), start: r.lives.map((l) => l.start), ready: r.lives.map((l) => l.ready), leave: r.lives.map((l) => l.leave) });

test("random programs run as in three_orders.py, under each rule", () => {
  assert.ok(ref.cases.length >= 50);
  for (const c of ref.cases) for (const rule of ["listing", "names", "values"] as Rule[]) assert.deepEqual(flat(run(c.prog.map(convert), { rule, width: c.width, window: c.window })), c.want[rule]);
});

test("so do the loops, at every setting the figures offer", () => {
  for (const loop of Object.keys(LOOPS) as Loop[]) for (const c of ref.loops[loop]) assert.deepEqual(flat(run(program(loop), c)), c.want, `${loop} ${c.rule} ${c.width} ${c.window}`);
});

test("every wait names an instruction that ended it", () => {
  for (const loop of Object.keys(LOOPS) as Loop[])
    for (const rule of ["listing", "names", "values"] as Rule[])
      for (const width of [2, 4])
        for (let window = 4; window <= 16; window++) {
          const { lives } = run(program(loop), { rule, width, window });
          for (const [j, l] of lives.entries()) {
            const by = lives[l.from];
            const where = `${loop} ${rule} ${width} ${window} #${j} ${l.why}`;
            // When the wait ended. A later start means that older instructions took every slot.
            const ends = [l.enter + 1];
            if (l.why === "value") ends.push(by.ready);
            if (l.why === "name") ends.push(program(loop)[l.from].writes === program(loop)[j].writes ? by.ready : by.start);
            if (l.why !== "line")
              for (let at = Math.max(...ends); at < l.start; at++) assert.equal(lives.filter((o, i) => i < j && o.start === at).length, width, where);
            if (l.why === "line") assert.ok(l.start - by.start <= 1 && l.start >= by.start, where);
            if (l.why === "window") assert.equal(by.leave, l.enter, where);
          }
        }
});

test("numbers in the note", () => {
  const cycles = (loop: Loop, rule: Rule, window: number, width = 2) => run(program(loop), { rule, width, window }).cycles;
  assert.deepEqual([cycles("records", "listing", 16), cycles("records", "names", 16), cycles("records", "values", 16)], [46, 43, 19]);
  assert.deepEqual([13, 12, 5, 4].map((w) => cycles("records", "values", w)), [19, 24, 28, 46]);
  for (const w of [4, 8, 16]) for (const width of [2, 4]) assert.equal(cycles("list", "values", w, width), 43);
  assert.equal(cycles("lists", "values", 16), 44);
  // The table of cycles per turn.
  assert.deepEqual(ref.per_turn.records, { "2,16": 2.75, "2,64": 2, "4,16": 2.75, "4,64": 1, "8,512": 1 });
  assert.ok(Object.values(ref.per_turn.list).every((x) => x === 10));
  // Turn three's load faults: what is done when it comes to the front.
  assert.equal(ref.fault.trap.cycle, 15);
  assert.deepEqual(ref.fault.ready.slice(8), [15, 6, -1, 7, 17, 8, -1, 9]);
});

test("a turn costs at least its chain, its width and its window", () => {
  const long = (loop: Loop, width: number, window: number, turns: number) =>
    run(Array.from({ length: turns }, () => LOOPS[loop]).flat(), { rule: "values", width, window }).cycles;
  for (const [loop, chain] of [["records", 1], ["list", MISS]] as [Loop, number][])
    for (const width of [2, 4])
      for (const window of [16, 64]) {
        const n = LOOPS[loop].length;
        const bound = Math.max(chain, n / width, (MISS * n) / window);
        const turn = (long(loop, width, window, 200) - long(loop, width, window, 100)) / 100;
        assert.ok(turn >= bound && turn <= bound * 1.1, `${loop} ${width} ${window}: ${turn} against ${bound}`);
      }
});
