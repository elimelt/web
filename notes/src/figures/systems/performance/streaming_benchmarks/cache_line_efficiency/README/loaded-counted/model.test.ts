import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { loaded, rows, SPAN, STEP } from "./model.ts";

const note = new URL("../../../../../../../../content/systems/performance/streaming_benchmarks/cache_line_efficiency/", import.meta.url);
const read = (file: string): string => readFileSync(new URL(file, note), "utf8");
const [seq8, written, compiled] = rows;

test("bytes loaded are those of the machine code", () => {
  const loops = read("README-experiments/loops-arm64.s").trim().split("\n\n");
  const width: Record<string, number> = { "ldr x": 8, "ldrb w": 1 };
  const loads = loops.map((loop) => {
    const all = [...loop.matchAll(/^\s+(ldrb?)\s+([xw])\d+, \[x20/gm)];
    assert.equal(all.length, 1);
    assert.match(loop, new RegExp(`add\\s+x8, x8, #${STEP}`));
    return width[`${all[0][1]} ${all[0][2]}`];
  });
  assert.deepEqual(loads, [seq8.loads, compiled.loads]);
});

test("the same bytes can change the sum", () => {
  const out = read("README-experiments/flip.txt").trim().split("\n");
  const maps = [out[1] + out[2], out[4] + out[5]];
  [seq8, compiled].forEach((row, i) => {
    const drawn = Array.from({ length: SPAN }, (_, b) => (loaded(row, b) ? "#" : ".")).join("");
    assert.equal(drawn, maps[i].repeat(SPAN / STEP));
  });
});

test("bytes counted are those of the source", () => {
  const c = read("benchmark.c");
  const body = (name: string): string => c.slice(c.indexOf(`double ${name}(`), c.indexOf("\n}\n", c.indexOf(`double ${name}(`)));
  assert.match(body("seq_partial"), /return \(n \/ CACHE_LINE \* 8\) \//);
  assert.match(body("seq_full"), /return \(n\) \//);
  assert.match(body("seq_full"), /memcpy\(tmp, buf \+ i, CACHE_LINE\)/);
  assert.match(c, /#define CACHE_LINE 64\n/);
  assert.deepEqual([seq8.counts, written.counts, compiled.counts, written.loads], [8, 64, 64, 64]);
});
