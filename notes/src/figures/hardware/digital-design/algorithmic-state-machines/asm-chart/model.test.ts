// The chart runner against Icarus Verilog's record of the same circuits.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { COUNTERS, GCD, LINES, linesOf, run } from "./model.ts";
import { describe, render } from "./render.ts";

const dir = new URL("../../../../../../content/hardware/digital-design/algorithmic-state-machines-experiments/", import.meta.url);
const lines = (f: string) => readFileSync(new URL(f, dir), "utf8").trim().split("\n");

test("the four counters agree with count.txt, cycle by cycle", () => {
  const state = { first: ["S_idle", "S_run"], next: ["S_idle", "S_run"], exit: ["S_idle", "S_run"], split: ["S_idle", "S_run", "S_test"] };
  const rows = lines("count.txt");
  for (const [name, codes] of Object.entries(state)) {
    const mine = run(COUNTERS[name]).slice(1);
    const theirs = rows.map((r) => r.match(new RegExp(`${name} (\\d+) (\\d+)`))!.slice(1).map(Number)).map(([s, n]) => [codes[s], n]);
    assert.deepEqual(mine.map((c) => [c.state, c.regs.n]), theirs.slice(0, mine.length), name);
    assert.equal(mine.at(-1)!.regs.n, name === "first" ? 4 : 3);
  }
  assert.deepEqual(Object.values(COUNTERS).map((c) => run(c).length - 2), [4, 3, 4, 6]);
});

test("the GCD chart agrees with trace.txt in state, registers and signals", () => {
  const runs = new Map<string, string[]>();
  for (const l of lines("trace.txt")) {
    const [x, y, ...rest] = l.split(" ");
    const k = `${x} ${y}`;
    runs.set(k, [...(runs.get(k) ?? []), rest.join(" ")]);
  }
  assert.equal(runs.size, 6);
  for (const [k, theirs] of runs) {
    const [x, y] = k.split(" ").map(Number);
    const mine = run(GCD, { x, y });
    assert.equal(mine.length, theirs.length, k);
    mine.forEach((c, t) => {
      const s = ["ready", "load", "sub_a", "sub_b"].map((n) => (c.signals.includes(n) ? 1 : 0)).join("");
      const regs = t ? `${c.regs.a} ${c.regs.b}` : theirs[0].split(" ").slice(1, 3).join(" "); // unknown, or left from the last pair
      assert.equal(`${c.state === "S_idle" ? 0 : 1} ${regs} ${s}`, theirs[t], `${k} cycle ${t}`);
    });
  }
});

test("each box points at the line of gcd.sv that names it", () => {
  const code = lines("gcd.sv");
  const want: Record<string, RegExp> = { S_idle: /assign ready/, start: /S_idle: if \(start\)/, load: /assign load/, S_calc: /S_calc: if/, eq: /S_calc: if \(a_eq_b\)/, gt: /a_gt_b/, sub_a: /assign sub_a/, sub_b: /assign sub_b/ };
  for (const [id, at] of Object.entries(LINES)) for (const n of at) assert.match(code[n - 1], want[id]);
  assert.deepEqual(run(GCD, { x: 12, y: 18 }).map(linesOf), [[26, 27, 20], [29], [28], [21], [26]]);
});

test("a zero never lets go", () => {
  assert.equal(run(GCD, { x: 5, y: 0 }, 400).length, 400);
});

test("every path of a chart has a drawn line, and every state renders", () => {
  for (const c of [...Object.values(COUNTERS), GCD])
    for (const n of c.nodes) for (const e of n.kind === "test" ? [`${n.id}:yes`, `${n.id}:no`] : [n.id]) assert.ok(c.edges[e], e);
  assert.match(render("first", 4), /as-wait[^>]*>4</);
  assert.equal(describe(run(COUNTERS.first), 4), "Cycle 4. n = 3? Yes. Waiting for the edge: n ← 4 and S_idle.");
});
