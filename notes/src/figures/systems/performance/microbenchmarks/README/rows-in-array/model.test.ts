import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BANKS, LARGEST, ROW_BYTES, bank, rows, send } from "./model.ts";
import { field, render, words } from "./render.ts";

test("a row for every megabyte", () => {
  for (let s = 0; s <= LARGEST; s++) assert.equal(rows(s) * BANKS * ROW_BYTES, 2 ** s * 2 ** 20);
});

test("hits come as often as open rows over rows in the array", () => {
  for (let s = 0; s <= LARGEST; s++) {
    const b = bank(s, 11);
    const n = 400 * rows(s);
    send(b, n);
    const expected = n / rows(s);
    assert.ok(Math.abs(b.hits - expected) <= 5 * Math.sqrt(expected) * Math.sqrt(1 - 1 / rows(s)), `${b.hits} of ${n}, expected ${expected}`);
  }
});

test("the same share as the Python count over whole addresses", () => {
  const text = readFileSync("content/systems/performance/microbenchmarks/README-experiments/open_row.txt", "utf8");
  const line = text.split("\n").find((l) => l.startsWith("256 banks, 4 KB rows"))!;
  assert.match(line, /1 in 4096/);
  const counted = Number(/([\d.]+) counted/.exec(line)![1]);
  const b = bank(LARGEST, 3);
  send(b, 4_000_000);
  assert.ok(Math.abs(b.hits / b.loads - counted) < 4e-5, `${b.hits / b.loads} against ${counted}`);
});

test("every size draws inside its field", () => {
  for (let s = 0; s <= LARGEST; s++)
    for (let seed = 0; seed < 40; seed++) {
      const svg = field(bank(s, seed));
      assert.doesNotMatch(svg + words(bank(s, seed)), /NaN|undefined/);
      for (const [, x, y] of svg.matchAll(/cx="([\d.]+)" cy="([\d.]+)" r="[46]/g)) assert.ok(Number(x) < 320 && Number(y) < 320);
    }
  // The picture before anyone touches it: a thousand loads, no luck.
  assert.match(render(), /<dd>1,000<\/dd>/);
  assert.match(render(), /<dd>0<\/dd>/);
});
