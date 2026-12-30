import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "../../../../../../../content/systems/operating-systems/memory/paging-experiments/tables.json" with { type: "json" };
import { BITS, MOST, PAGES, addCut, best, cost, levels, moveCut, places, prefixes, size, sizes } from "./model.ts";

/** Builds the tree page by page and counts the tables it had to make. */
function build(cut: number[], pages: number[]): number {
  const made = new Map<string, number>([["", 8 * 2 ** cut[0]]]);
  for (const p of pages) {
    const bits = p.toString(2).padStart(BITS, "0");
    let at = 0;
    for (let i = 0; i + 1 < cut.length; i++) {
      at += cut[i];
      made.set(`${i}:${bits.slice(0, at)}`, 8 * 2 ** cut[i + 1]);
    }
  }
  return [...made.values()].reduce((a, b) => a + b, 0);
}

test("the count of tables matches a tree built page by page", () => {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 150; round++) {
    const places = [...new Set(Array.from({ length: random(MOST) }, () => 1 + random(BITS - 1)))].sort((a, b) => a - b);
    const cut = sizes(places);
    assert.equal(cost(cut), build(cut, PAGES), cut.join(" "));
  }
});

test("9 9 9 9 needs as many tables as the kernel says it made", () => {
  // VmPTE leaves out the top table. It counts a spare table kept with the 2 MiB
  // page, which the model counts as 512 small pages and gives a table too.
  assert.equal(cost([9, 9, 9, 9]) / 1024 - 4, data.VmPTE);
  assert.deepEqual(levels([9, 9, 9, 9]).map((l) => l.tables), [1, 3, 3, 6]);
});

test("the model gives what Linux reported for 4,096 pages laid out three ways", () => {
  const file = new URL("../../../../../../../content/systems/operating-systems/memory/page-fault-experiments/pt_size_results.jsonl", import.meta.url);
  const recorded = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const start = 2 ** 34; // at the start of a top slot, so no range straddles one
  for (const { layout, page_table_kib } of recorded) {
    const stride = layout.startsWith("dense") ? 1 : layout.includes("2 MiB") ? 512 : 512 ** 2;
    const pages = Array.from({ length: 4096 }, (_, i) => start + i * stride);
    const l = levels([9, 9, 9, 9], prefixes(pages));
    // The recorded numbers are growth, and the process already had the tables above.
    const grown = stride === 1 ? l.slice(3) : stride === 512 ? l.slice(2) : l.slice(1);
    assert.equal(grown.reduce((n, x) => n + x.tables * x.bytes, 0) / 1024, page_table_kib, layout);
  }
});

test("the cheapest cuts are the cheapest", () => {
  const all = best();
  const compositions = function* (n: number, k: number): Generator<number[]> {
    if (k === 1) yield [n];
    else for (let a = 1; a <= n - k + 1; a++) for (const rest of compositions(n - a, k - 1)) yield [a, ...rest];
  };
  for (let k = 1; k <= 4; k++) assert.equal(all[k].cost, Math.min(...[...compositions(BITS, k)].map((c) => cost(c))));
  for (let k = 1; k <= MOST; k++) {
    assert.equal(all[k].cut.length, k);
    assert.equal(cost(all[k].cut), all[k].cost);
  }
});

test("the numbers in the text", () => {
  const kib = (cut: number[]) => cost(cut) / 1024;
  assert.equal(kib([36]), 512 * 1024 ** 2);
  assert.equal(kib([18, 18]), 8192);
  assert.equal(kib([9, 9, 9, 9]), 52);
  assert.deepEqual([2, 3, 4, 6].map((k) => best()[k].cost / 1024), [7168, 240, 50, 17.75]);
  assert.equal(PAGES.length * 4, 4124);
});

test("moving and adding cuts", () => {
  assert.deepEqual(sizes([]), [36]);
  assert.deepEqual(places([9, 9, 9, 9]), [9, 18, 27]);
  assert.deepEqual(addCut([]), [18]);
  assert.deepEqual(moveCut([9, 18, 27], 1, 40), [9, 26, 27]);
  assert.deepEqual(moveCut([9, 18, 27], 0, -5), [1, 18, 27]);
  let cuts: number[] = [];
  for (let i = 0; i < 50; i++) cuts = addCut(cuts);
  assert.equal(cuts.length, MOST - 1);
  assert.equal(new Set(cuts).size, MOST - 1);
  assert.deepEqual([size(16), size(53248), size(18176), size(2 ** 39), size(7 * 2 ** 20)], ["16 bytes", "52 KiB", "17.8 KiB", "512 GiB", "7 MiB"]);
});
