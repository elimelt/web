import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { File, firstWindow, nextWindow, parse } from "./model.ts";
import { BLOCKS, OPENS, rowsHtml, sumHtml, trace } from "./render.ts";

const recorded = (v: string) =>
  gunzipSync(readFileSync(new URL(`../../../../../../../content/systems/operating-systems/memory/page-cache-experiments/readahead-${v}.txt.gz`, import.meta.url))).toString().trim().split("\n");

/** Runs that touch are one run, however many steps the kernel took. */
function join(runs: [number, number][]): string {
  const out: [number, number][] = [];
  for (const [a, n] of runs) {
    const last = out[out.length - 1];
    if (last && last[0] + last[1] === a) last[1] += n;
    else out.push([a, n]);
  }
  return out.map((r) => r.join("+")).join(",");
}

/** Programs whose fetches differ from what the kernel's trace showed, and how many there were. */
function compare(version: string): { all: number; wrong: string[] } {
  let blocks = 0, all = 0;
  const wrong: string[] = [];
  for (const line of recorded(version)) {
    if (line.startsWith("# blocks ")) blocks = Number(line.slice(9));
    if (line.startsWith("#")) continue;
    const [program, ...want] = line.split("|");
    const file = new File(blocks, 32, version === "6.18");
    const got = parse(program, blocks).reads.map((r) => join(file.read(r.from, r.to).fetches.map((f) => [f.start, f.size])));
    all++;
    if (got.join("|") !== want.join("|")) wrong.push(program);
  }
  return { all, wrong };
}

test("Linux 7.4 fetched the same blocks for every recorded program", () => {
  const { all, wrong } = compare("7.4");
  assert.equal(all, 2700);
  assert.deepEqual(wrong, []);
});

test("Linux 6.18 did too, but for one program", () => {
  const { all, wrong } = compare("6.18");
  assert.equal(all, 2700);
  assert.ok(wrong.length <= 1, wrong.join("\n"));
});

test("window sizes are those of the kernel's comment for a 128 KiB maximum", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 8, 9, 32].map((n) => firstWindow(n, 32)), [4, 4, 8, 8, 16, 16, 32, 32]);
  assert.deepEqual([1, 4, 16, 17, 32].map((n) => nextWindow(n, 32)), [4, 8, 32, 32, 32]);
});

test("a program that reads in order waits once", () => {
  const t = trace(Array.from({ length: 40 }, (_, i) => i).join(" "));
  assert.equal(t.waits, 1);
  assert.deepEqual(t.rows.flatMap((r) => r.fetches.map((f) => f.size)), [4, 8, 4, 8, 8, 16, 16]);
  assert.match(trace(Array.from({ length: 50 }, (_, i) => i).join(" ")).rows.length.toString(), /^40$/);
});

test("72 blocks is the most that four reads of one block can fetch", () => {
  let most = 0;
  const go = (seq: number[]) => {
    const file = new File(BLOCKS);
    let last = -1;
    for (const b of seq) file.read((last = b), b);
    if (seq.length === 4) return void (most = Math.max(most, file.cache.size));
    if (seq.length < 2) for (let i = 0; i < BLOCKS; i++) go([...seq, i]);
    else {
      // Only these can fetch more than one block: block 0, a mark, the block after the last read, a block after cached ones.
      const next = new Set([0, last + 1]);
      for (const [i, f] of file.cache) for (const c of [f.mark ? i : 0, file.cache.has(i + 1) ? 0 : i + 1]) next.add(c);
      for (const i of next) if (i < BLOCKS) go([...seq, i]);
    }
  };
  go([]);
  assert.equal(most, 72);
  assert.equal(trace("0 4 13 12").fetched, 72);
});

test("the figure survives odd input", () => {
  for (const s of ["", "   ", "0-127", "127", "5 5 5", "1,2,3"]) assert.equal(trace(s).wrong, undefined, s);
  for (const s of ["x", "128", "7-3", "<b>", "1 2 -"]) assert.notEqual(trace(s).wrong, undefined, s);
  assert.doesNotMatch(sumHtml(trace("<img src=x>")), /<img/);
  assert.equal(rowsHtml(trace(OPENS)).match(/<li>/g)!.length, 7);
  assert.ok(trace(Array(300).fill("1").join(" ")).cut);
});
