import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { BLOCK, board, compact, FIRST_BLOCK, USED, type Pages } from "./model.ts";

const DATA = "content/systems/operating-systems/memory/huge-pages-experiments/board-runs.jsonl.gz";
interface Run { kernel: string; kept: string; where: string; seed: number; regular: boolean; pins: number; moved: number; huge_before: number; huge_after: number; empty_after: number; before: Pages[] }
const runs: Run[] = gunzipSync(readFileSync(DATA)).toString().trim().split("\n").map((l) => JSON.parse(l));
const rows = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, k) => a - 1 + k);

/** The same thing page by page: the lowest page that can move goes to the highest free frame outside an empty block. */
function pageByPage(before: Pages[]): { moved: number; huge: number } {
  const zone = before.map(([free, movable, stuck]) => [..."f".repeat(free), ..."m".repeat(movable), ..."s".repeat(stuck)]);
  let moved = 0;
  for (;;) {
    const from = zone.findIndex((b) => b.includes("m"));
    const to = zone.findLastIndex((b) => b.includes("f") && b.some((p) => p !== "f"));
    if (from < 0 || to <= from) break;
    zone[from][zone[from].indexOf("m")] = "f";
    zone[to][zone[to].indexOf("f")] = "m";
    moved++;
  }
  return { moved, huge: zone.filter((b) => b.every((p) => p === "f")).length };
}

test("the model agrees with moving one page at a time", () => {
  let seed = 11;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let run = 0; run < 60; run++) {
    const before = Array.from({ length: 8 }, (): Pages => {
      const stuck = random(4) ? 0 : 1 + random(3);
      const movable = random(BLOCK - stuck + 1);
      return [BLOCK - stuck - movable, movable, stuck];
    });
    const { moved, huge } = compact(before);
    assert.deepEqual({ moved, huge }, pageByPage(before));
  }
});

test("recorded guests: the kernel empties the blocks the model empties, but for a few", () => {
  const random = runs.filter((r) => !r.regular);
  assert.equal(random.length, 36);
  for (const r of random) {
    const m = compact(r.before);
    // The kernel samples blocks for free pages and passes over some, so it never does better.
    assert.ok(m.huge >= r.empty_after - 1 && m.huge - r.empty_after <= 36, `${r.kernel} ${r.where} ${r.seed}: ${m.huge} against ${r.empty_after}`);
    assert.ok(m.moved >= r.moved && r.moved > 0.73 * m.moved, `${r.moved} of ${m.moved}`);
  }
});

test("the picture is 24 blocks of the first recorded run", () => {
  assert.deepEqual(runs[0].before.slice(FIRST_BLOCK, FIRST_BLOCK + USED.length), board([]));
});

test("what the text says", () => {
  assert.equal(compact(board([])).huge, 12);
  assert.equal(compact(board(rows(1, 12))).huge, 0);
  assert.equal(compact(board(rows(13, 24))).huge, 12);
  // The other way round, the first case gives all twelve.
  assert.equal(compact(board(rows(1, 12)).reverse()).huge, 12);
  // No eleven pages are enough: every block that gets emptied has to have one.
  assert.ok(compact(board(rows(1, 11))).huge > 0);
  const seven = runs.filter((r) => r.kernel === "7.4.0" && r.kept === "1/2" && !r.regular);
  const after = (where: string) => seven.filter((r) => r.where === where).map((r) => r.huge_after);
  assert.deepEqual([after("none"), after("low"), after("high")], [[281, 230, 256], [18, 20, 18], [274, 232, 269]]);
});
