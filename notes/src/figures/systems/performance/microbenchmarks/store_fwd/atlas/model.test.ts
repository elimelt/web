import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CELLS, CLAUSES, ROWS, SIZE, blamed, find, parse, score, step } from "./model.ts";
import { bars, render } from "./render.ts";

const experiments = new URL("../../../../../../../content/systems/performance/microbenchmarks/store_fwd-experiments/", import.meta.url);
const summary = JSON.parse(readFileSync(new URL("summary.json", experiments), "utf8"));
const all = parse("cross 8 start size end 32");

test("every bar is a recorded median, and none is missing", () => {
  let n = 0;
  for (const [key, cells] of Object.entries<number[][]>(summary.grid)) {
    const [s, l] = key.split("x").map(Number);
    for (let d = 0; d <= s - l; d++, n++) {
      const c = find(s, l, d)!;
      assert.deepEqual([c.median, c.q1, c.q3], cells[d + l], `${key} at ${d}`);
    }
  }
  assert.equal(CELLS.length, n);
  assert.equal(ROWS.length, 28);
});

test("counts and ranges the note states", () => {
  const some = (f: (c: (typeof CELLS)[number]) => boolean) => CELLS.filter(f).map((c) => c.median).sort((a, b) => a - b);
  const free = some((c) => c.kind === "free");
  const small = some((c) => c.kind === "forwarded" && c.s <= 8);
  const vector = some((c) => c.kind === "forwarded" && c.s > 8);
  const stalled = some((c) => c.kind === "stalled");
  assert.deepEqual([free, small, vector, stalled].map((x) => [x.length, x[0], x.at(-1)]), [[6, 0.5, 0.5], [27, 5, 5.4], [224, 6, 8.04], [293, 19.74, 20.88]]);
  assert.equal(CELLS.filter((c) => c.kind === "stalled" && c.s <= 8).length, 0);
  assert.deepEqual(CELLS.filter((c) => c.kind === "free").map((c) => `${c.s}/${c.l}/${c.d}`), ["1/1/0", "4/1/0", "4/4/0", "8/1/0", "8/4/0", "8/8/0"]);
});

test("loads that hang over an edge all stalled", () => {
  const over: number[] = [];
  for (const [key, cells] of Object.entries<number[][]>(summary.grid)) {
    const [s, l] = key.split("x").map(Number);
    for (let d = 1 - l; d < s; d++) if (d < 0 || d + l > s) over.push(cells[d + l][0]);
  }
  assert.equal(over.length, 1179);
  assert.ok(Math.min(...over) >= 18.99 && Math.max(...over) < 25);
});

test("the conditions match every stall and three loads that did not stall", () => {
  assert.deepEqual(score(new Map()), { left: 293, wrong: [] });
  assert.deepEqual(["cross 8", "start size", "end 32"].map((g) => score(parse(g)).left), [252, 125, 165]);
  const { left, wrong } = score(all);
  assert.equal(left, 0);
  assert.deepEqual(wrong.map((c) => [c.s, c.l, c.d]), [[16, 2, 7], [32, 2, 7], [64, 2, 7]]);
});

test("no other choice of numbers matches every stall and as few other loads", () => {
  const seen: string[] = [];
  for (const a of [undefined, ...CLAUSES[0].choices]) for (const b of [undefined, ...CLAUSES[1].choices]) for (const c of [undefined, ...CLAUSES[2].choices]) {
    const on = new Map<string, number>();
    [a, b, c].forEach((n, i) => { if (n !== undefined) on.set(CLAUSES[i].name, n); });
    const { left, wrong } = score(on);
    if (left === 0 && wrong.length <= 3) seen.push([a, b, c].join(" "));
  }
  assert.deepEqual(seen, [`8 ${SIZE} 32`]);
});

test("conditions are read from words, and nonsense is left out", () => {
  assert.deepEqual([...parse("cross 8 start size end 32")], [["cross", 8], ["start", 0], ["end", 32]]);
  assert.deepEqual([...parse("cross 9 nothing 8 end")], []);
  assert.deepEqual([...parse("")], []);
});

test("the printed rule agrees with every cell", () => {
  assert.match(execFileSync("python3", [new URL("forwards.py", experiments).pathname], { encoding: "utf8" }), /agrees with 550 loads inside a store and 1179/);
});

test("the two Sandy Bridge sentences miss one stall under 16 and 32-byte stores", () => {
  const crosses = (n: number, l: number, d: number) => Math.floor(d / n) !== Math.floor((d + l - 1) / n);
  const old = CELLS.filter((c) => (c.s === 16 || c.s === 32) && !(c.s === 32 && c.l === 32));
  assert.equal(old.filter((c) => c.kind === "stalled").length, 57);
  const miss = old.filter((c) => (((c.l === 4 || c.l === 8) && crosses(8, c.l, c.d)) || (c.s === 32 && crosses(16, c.l, c.d))) !== (c.kind === "stalled"));
  assert.deepEqual(miss.map((c) => [c.s, c.l, c.d]), [[32, 2, 23]]);
});

test("steps stay inside, and the markup draws every load once", () => {
  assert.equal(step(find(64, 1, 63)!, 1, 0).d, 63);
  assert.deepEqual([step(find(64, 32, 32)!, 0, 1).l, step(find(64, 32, 32)!, 0, 1).d], [64, 0]);
  assert.equal(step(find(1, 1, 0)!, -1, -1).s, 1);
  for (const on of [new Map<string, number>(), all]) {
    for (const row of ROWS) {
      const drawn = [...bars(row, on).matchAll(/class="fa-(free|forwarded|stalled|unmatched)" d="([^"]*)"/g)].reduce((n, m) => n + m[2].split("z").length - 1, 0);
      assert.equal(drawn, row.cells.length);
    }
  }
  assert.ok(CELLS.some((c) => blamed(c, all)));
  assert.match(render(), /All 293 stalls match.*3 loads match without stalling/);
});
