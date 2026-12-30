// The map against a formula: a stride of whole lines walks a page in steps,
// so it can only reach the places that the common divisor allows.
import assert from "node:assert/strict";
import { test } from "node:test";
import { COLOURS, LINES_PER_PAGE, SETS, SIZE, WAYS, clamp, pass } from "./model.ts";
import { bars, cells, reading } from "./render.ts";
import times from "./times.json" with { type: "json" };

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

test("sets reached by strides of whole lines, contiguous memory", () => {
  for (const s of [16, 32, 48, 704, 720, 736, 752, 768, 8192, 16384, 32768, 32784, 65536]) {
    const p = pass(s, "2m");
    const possible = SETS / gcd(SETS, s / 16);
    assert.equal(p.lines, Math.ceil(SIZE / s));
    assert.equal(p.reached, Math.min(possible, p.lines), `stride ${s}`);
    assert.equal(p.sets.reduce((a, b) => a + b), p.lines);
  }
});

test("frames change the row and never the column", () => {
  for (const s of [704, 736, 768, 32768]) {
    const cols = (pages: "2m" | "4k") => {
      const used = new Set<number>();
      pass(s, pages).sets.forEach((n, i) => n && used.add(i % LINES_PER_PAGE));
      return [...used].sort((a, b) => a - b);
    };
    assert.deepEqual(cols("4k"), cols("2m"));
    assert.equal(cols("2m").length, LINES_PER_PAGE / gcd(LINES_PER_PAGE, s / 16));
  }
  assert.equal(pass(32768, "4k").reached, COLOURS);
});

test("from 700 to 777 only 704, 736 and 768 overfill their sets; they and 730 are the slow ones", () => {
  const crowded = Array.from({ length: 78 }, (_, i) => 700 + i).filter((s) => pass(s, "2m").crowded > 0);
  assert.deepEqual(crowded, [704, 736, 768]);
  const slowest = times["4k"].map((t, i) => [t, 700 + i]).sort((a, b) => b[0] - a[0]).slice(0, 4).map(([, s]) => s);
  assert.deepEqual(slowest.sort(), [704, 730, 736, 768]);
  assert.ok(pass(705, "4k").crowded / pass(705, "4k").lines < 0.2);
  assert.equal(pass(32768, "2m").reached, 1);
  assert.equal(WAYS, 16);
});

test("a cache of 4,096 sets of 16 holds stride 736 and neither 704 nor 768", () => {
  const fits = [704, 736, 768].filter((s) => Math.ceil(SIZE / s) <= (4096 / gcd(4096, s / 16)) * 16);
  assert.deepEqual(fits, [736]);
});

test("odd input is put right, and every state draws", () => {
  assert.deepEqual(["", "-3", "1e99", "x", "704.4"].map(clamp), [1, 1, SIZE / 2 - 1, 1, 704]);
  for (const s of [1, 704, SIZE / 2 - 1]) {
    const p = pass(s, "4k");
    assert.match(cells(p), /cs-fits/);
    assert.ok(reading(s, "4k", p).length < 200);
    assert.equal(bars(s, "4k").match(/<rect/g)?.length, 78);
  }
});
