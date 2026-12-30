import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { blocks, FIRST, FRAMES, giveBack, largest, longestRun, start, USED } from "./model.ts";

const DATA = "content/systems/operating-systems/memory/page-frames-experiments/";
const recorded = (name: string): { kernel: number[]; free: boolean[] } => {
  const [line, hex] = gunzipSync(readFileSync(`${DATA}${name}.map.gz`)).toString().split("\n");
  return { kernel: line.trim().split(/\s+/).slice(4).map(Number), free: [...hex].flatMap((d) => [8, 4, 2, 1].map((b) => (parseInt(d, 16) & b) > 0)) };
};

// The kernel's __free_one_page() run on real lists: every free block is stored under its first frame, one page comes back at a time.
function comeBack(order: number[], frames: number): Map<number, number> {
  const lists = new Map<number, number>();
  for (const page of order) {
    let at = page;
    let size = 0;
    while (size < 5) {
      const buddy = at ^ (1 << size);
      if (buddy >= frames || lists.get(buddy) !== size) break;
      lists.delete(buddy);
      at &= buddy;
      size++;
    }
    lists.set(at, size);
  }
  return lists;
}
let seed = 7;
const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;

test("four recorded machines: the free frames alone give the kernel's own counts", () => {
  for (const name of ["kept-1-in-2", "kept-1-in-16", "kept-1-in-512", "movable-1-in-16"]) {
    const { kernel, free } = recorded(name);
    const counts = Array(11).fill(0);
    for (let at = 0; at < free.length; at += 1024) for (const b of blocks(free.slice(at, at + 1024), 10)) counts[b.order]++;
    assert.deepEqual(counts, kernel, name);
  }
});

test("the order in which pages come back makes no difference, and each walk ends where the kernel's does", () => {
  for (let run = 0; run < 500; run++) {
    const free = Array.from({ length: FRAMES }, () => random(4) > 0);
    const pages = free.flatMap((f, i) => (f ? [i] : [])).sort(() => random(3) - 1);
    const lists = comeBack(pages, FRAMES);
    assert.deepEqual(blocks(free).map((b) => [b.at, b.order]), [...lists].sort((a, b) => a[0] - b[0]));
    if (!pages.length) continue;
    const last = pages.at(-1)!;
    const steps = giveBack(free.map((f, i) => f && i !== last), last);
    const end = [...lists].find(([at, order]) => at <= last && last < at + (1 << order))!;
    assert.equal(steps.length - 1, end[1]);
    assert.ok(steps.slice(0, -1).every((s) => s.result === "merged"));
  }
});

test("the picture is 32 frames of the refused machine", () => {
  const { free } = recorded("kept-1-in-16");
  assert.deepEqual(free.slice(FIRST, FIRST + FRAMES), start());
  // The next 32 have pages in use too, which is where a merge of the whole picture stops.
  assert.ok(free.slice(FIRST + FRAMES, FIRST + 2 * FRAMES).includes(false));
});

test("what the text says about it", () => {
  const free = start();
  assert.deepEqual(blocks(free.slice(0, 16)).map((b) => b.order).sort(), [0, 1, 2, 3]);
  assert.equal(largest(free), 3);
  // One page back makes 64 KB, through four merges.
  const steps = giveBack(free, USED[0]);
  assert.equal(steps.filter((s) => s.result === "merged").length, 4);
  // 64 KB in a row that is no block of 64 KB.
  const row = Array.from({ length: FRAMES }, (_, i) => i >= 8 && i < 24);
  assert.equal(longestRun(row), 16);
  assert.equal(largest(row), 3);
  // The least that must be in use to stop a block of 64 KB is one page in each 16.
  const two = (a: number, b: number) => largest(Array.from({ length: FRAMES }, (_, i) => i !== a && i !== b));
  for (let a = 0; a < 32; a++) assert.ok(largest(Array.from({ length: FRAMES }, (_, i) => i !== a)) >= 4);
  assert.equal(two(0, 31), 3);
});
