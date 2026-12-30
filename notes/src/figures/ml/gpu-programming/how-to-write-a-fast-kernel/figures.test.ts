// Against three references that share no code with the figures: the counts
// from running the CUDA source on a CPU (results/counts.txt), random index
// expressions evaluated in Python (fixture.json, from make_fixture.py in
// how-to-write-a-fast-kernel-index-lab/), and brute force.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { WIDTHS, column, padding, passes } from "./banks/model.ts";
import { SHAPES, cover, fewest } from "./shapes/model.ts";
import { BLOCKS, KERNELS, N, THREADS, VARS, compile, fault, parse, run, sectors, type Kernel } from "./workbench/model.ts";
import { render } from "./workbench/render.ts";

const FOLDER = new URL("../../../../../content/ml/gpu-programming/how-to-write-a-fast-kernel-experiments/", import.meta.url);
const counts = readFileSync(new URL("results/counts.txt", FOLDER), "utf8");
const source = readFileSync(new URL("transpose.cu", FOLDER), "utf8");
const fixture = JSON.parse(readFileSync(new URL("./workbench/fixture.json", import.meta.url), "utf8"));

const UNSIGNED: Array<[string, number]> = [
  ["(threadIdx.x - 1) % blockDim.x", 1023],
  ["threadIdx.x - 1", -1],
  ["(threadIdx.x - 1) / 2", 2147483647],
  ["-threadIdx.x - 1", -1],
  ["(j - 5) / 2", -1],
  ["(j - 5) % 2", 0],
  ["(j - 5) / 2 * blockIdx.x", -5],
  ["(j - 5) % blockDim.x", 1022],
  ["-blockIdx.x / 3", 1431655763],
  ["N * N * blockDim.x", 0],
  ["blockIdx.x * 1000003 * 4099 % 8191", 7916],
  ["(j - N) / blockIdx.x", 858991821],
];

/** Cost of one line of one kernel at 8192 x 8192, from counts.txt. */
function recorded(kernel: string, line: string): number {
  const block = counts.split(/\n(?=transpose_)/).find((b) => b.startsWith(`${kernel} 8192 x 8192: 0 wrong`));
  assert.ok(block, kernel);
  return Number(block.match(new RegExp(`${line} +\\d+ warp instructions +(\\d+)`))![1]);
}

test("the workbench counts what the CUDA source does", () => {
  for (const [id, name] of [["slow", "transpose_slow"], ["reads", "transpose_reads"], ["patch", "transpose_patch"]] as const) {
    const r = run(KERNELS[id]);
    assert.equal(r.total, recorded(name, "global read") + recorded(name, "global write"), id);
    assert.equal(r.fault, "", id);
    assert.ok(r.exact);
  }
  assert.equal(recorded("transpose_reads", "global write"), recorded("transpose_reads_32x8", "global write"));
  const w = run(KERNELS.writes);
  assert.deepEqual([w.reads, w.writes, w.fault], [32, 4, ""]);
});

test("the edits named in the text are the lines of the CUDA source", () => {
  const c = (s: string) => s.replaceAll("N", "cols");
  assert.ok(source.includes(`int row = ${KERNELS.slow.row};`));
  assert.ok(source.includes(`int col = ${c(KERNELS.slow.col)};`));
  assert.ok(source.includes(`int col = ${c(KERNELS.reads.col)};`));
  assert.ok(source.includes(`int row = ${KERNELS.patch.row};`));
  assert.ok(source.includes(`int col = ${KERNELS.patch.col};`));
});

test("the sampled check agrees with a look at every element", () => {
  const every = (k: Kernel): boolean => {
    const seen = new Uint8Array(N * N);
    const env = { "threadIdx.x": 0, "blockIdx.x": 0, "blockDim.x": THREADS, N, j: 0 };
    for (let b = 0; b < N; b++)
      for (let j = 0; j < 8; j++)
        for (let t = 0; t < THREADS; t++) {
          env["blockIdx.x"] = b;
          env["threadIdx.x"] = t;
          env.j = j;
          const r = k.row(env);
          const c = k.col(env);
          if (r < 0 || c < 0 || r >= N || c >= N || seen[r * N + c]) return false;
          seen[r * N + c] = 1;
        }
    return true;
  };
  const wrong: Array<[string, string]> = [
    ["blockIdx.x", "threadIdx.x * 2 + j"],
    ["blockIdx.x % 1024", "j * blockDim.x + threadIdx.x"],
    ["blockIdx.x % 5000", "j * blockDim.x + threadIdx.x"],
    ["blockIdx.x", "(j * blockDim.x + threadIdx.x) % 8191"],
    ["threadIdx.x", "blockIdx.x"],
    ["blockIdx.x / 32 * 32 + threadIdx.x % 32", "(blockIdx.x % 32 * 8 + j) * 32 + threadIdx.x % 32"],
  ];
  for (const [row, col] of wrong) {
    const k = compile({ row, col });
    assert.ok(!every(k), `${row} | ${col}`);
    assert.notEqual(fault(k), "", `${row} | ${col}`);
  }
  // Right ones that the text doesn't name.
  for (const [row, col] of [
    ["blockIdx.x", "threadIdx.x % 512 * 2 + threadIdx.x / 512 + j * 1024"],
    ["N - 1 - blockIdx.x", "threadIdx.x * 8 + 7 - j"],
    ["blockIdx.x / 32 * 32 + threadIdx.x / 32", "(blockIdx.x % 32 * 8 + j) * 32 + threadIdx.x % 32"],
  ]) assert.equal(fault(compile({ row, col })), "", `${row} | ${col}`);
  assert.ok(BLOCKS.length > 40 && BLOCKS.at(-1) === N - 1);
});

test("random expressions match Python's values and sector counts", () => {
  const vars = [...VARS, "threadIdx.y", "blockIdx.y", "blockDim.y", "TILE"];
  for (const c of fixture.cases) {
    const f = parse(c.expr, vars) as (env: Record<string, number>) => number;
    const words = Array.from({ length: 32 }, (_, lane) => {
      const t = c.warp.w * 32 + lane;
      return f({ "threadIdx.x": t % 32, "threadIdx.y": Math.floor(t / 32), "blockIdx.x": c.warp.bx, "blockIdx.y": c.warp.by, "blockDim.x": 32, "blockDim.y": 8, N: fixture.N, TILE: 32, j: c.warp.j });
    });
    assert.deepEqual(words, c.words, c.expr);
    assert.equal(sectors(words).length, c.sectors, c.expr);
    assert.equal(passes(words), c.wavefronts, c.expr);
  }
});

test("what a reader may type: empty, broken, division by zero, long", () => {
  for (const bad of ["", "3 +", "(3", "threadIdx.z", "row", "j; N"]) assert.throws(() => parse(bad), /./, bad);
  assert.throws(() => run({ row: "blockIdx.x", col: "threadIdx.x / (j - j)" }), /division by zero/);
  assert.equal(parse("-7 / 2")({ "threadIdx.x": 0, "blockIdx.x": 0, "blockDim.x": 0, N: 0, j: 0 }), -3);
  assert.match(run({ row: "blockIdx.x", col: "threadIdx.x * 2 + j" }).fault, /twice/);
  assert.match(run({ row: "blockIdx.x", col: "threadIdx.x * 9 + j" }).fault, /outside/);
});

test("CUDA's indices are unsigned, N and j are not", () => {
  // Expected values printed by g++ with unsigned int for the three indices.
  const env = { "threadIdx.x": 0, "blockIdx.x": 5, "blockDim.x": 1024, N: 8192, j: 3 };
  for (const [expr, value] of UNSIGNED) assert.equal(parse(expr)(env), value, expr);
  // A rotation by one thread is a transpose, though it subtracts below zero.
  assert.equal(fault(compile({ row: "blockIdx.x", col: "j * blockDim.x + (threadIdx.x - 1) % blockDim.x" })), "");
  assert.throws(() => parse("4294967296"), /fit an int/);
});

test("one block's writes: a float in each of 8192 sectors, or 32 full sectors with 32 x 8 blocks", () => {
  const at = (cells: Array<[number, number]>) => sectors(cells.map(([row, col]) => col * N + row));
  const row = at(Array.from({ length: N }, (_, col) => [1, col]));
  assert.deepEqual([row.length, row[0].filter(Boolean).length], [8192, 1]);
  const block = at(Array.from({ length: 256 }, (_, i) => [i >> 5, i & 31]));
  assert.deepEqual([block.length, block.every((s) => s.every(Boolean))], [32, true]);
});

test("strides: 4, 8, 32 and 32 sectors at 1, 2, 8 and 100 floats", () => {
  const at = (stride: number) => sectors(Array.from({ length: 32 }, (_, i) => i * stride)).length;
  assert.deepEqual([1, 2, 8, 100].map(at), [4, 8, 32, 32]);
});

test("passes over the tile: the source at widths 32 and 33, and gcd(width, 32)", () => {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  for (const w of WIDTHS) {
    assert.equal(passes(column(w)), gcd(w, 32));
    assert.equal(padding(w).length, 32 * (w - 32));
  }
  assert.equal(passes(column(32)) * 2097152, recorded("transpose_tiled, width 32", "tile read"));
  assert.equal(passes(column(33)) * 2097152, recorded("transpose_tiled, width 33", "tile read"));
});

test("shapes: 4 + 32, 32 + 4, 8 + 4, and nothing below 12", () => {
  assert.deepEqual(SHAPES.map((s) => [s.at.length, cover(s.at).reads.length, cover(s.at).writes.length]), [[32, 4, 32], [32, 32, 4], [32, 8, 4]]);
  for (const s of SHAPES)
    for (const [r, c] of s.at) {
      assert.ok(cover(s.at).reads.some(([y, x]) => y === r && x <= c && c < x + 8));
      assert.ok(cover(s.at).writes.some(([y, x]) => x === c && y <= r && r < y + 8));
    }
  assert.equal(fewest(32), 12);
  // The margin note: 11 sectors in one square, and the least for two squares.
  assert.equal(Math.max(...Array.from({ length: 10 }, (_, i) => (i + 1) * (10 - i))), 30);
  assert.equal(Math.min(...Array.from({ length: 31 }, (_, i) => fewest(i + 1) + fewest(31 - i))), 14);
});

test("the build-time figure is the slow kernel, finished", () => {
  const html = render();
  assert.match(html, /134,217,728<\/b> sectors requested for the whole matrix, 8 times as many/);
  assert.match(html, /A correct transpose/);
});
