import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { FRAMES, REFS, fifo, lru, opt, play, replay } from "./model.ts";

/** Fewest faults of any choice of victims, by trying them all. */
function fewest(refs: string, size: number): number {
  const seen = new Map<string, number>();
  const go = (at: number, held: string): number => {
    if (at === refs.length) return 0;
    if (held.includes(refs[at])) return go(at + 1, held);
    const key = at + held;
    if (!seen.has(key)) {
      const sorted = (s: string) => [...s].sort().join("");
      const after = held.length < size ? [sorted(held + refs[at])] : [...held].map((v) => sorted(held.replace(v, refs[at])));
      seen.set(key, 1 + Math.min(...after.map((h) => go(at + 1, h))));
    }
    return seen.get(key)!;
  };
  return go(0, "");
}

/** Average faults when every victim is drawn at random, worked out exactly. */
function average(refs: string, size: number, at = 0, held = ""): number {
  if (at === refs.length) return 0;
  if (held.includes(refs[at])) return average(refs, size, at + 1, held);
  if (held.length < size) return 1 + average(refs, size, at + 1, held + refs[at]);
  return 1 + [...held].reduce((s, v) => s + average(refs, size, at + 1, held.replace(v, refs[at])), 0) / size;
}

test("the references are bzip2's", () => {
  const raw = gunzipSync(readFileSync(new URL("../../../../../../../content/systems/operating-systems/memory/page-fault-experiments/traces/bzip2.u16.gz", import.meta.url)));
  const names: number[] = [];
  const letters = Array.from({ length: 24 }, (_, i) => {
    const page = raw.readUInt16LE((310787 + i) * 2);
    if (!names.includes(page)) names.push(page);
    return "ABCDEFGH"[names.indexOf(page)];
  });
  assert.equal(letters.join(""), REFS);
});

test("the text's counts", () => {
  assert.equal(play(lru).faults, 14);
  assert.equal(play(fifo).faults, 17);
  assert.equal(play(opt()).faults, 9);
  assert.equal(fewest(REFS, FRAMES), 9);
  assert.equal(play(lru, REFS, 4).faults, 5);
  const mean = average(REFS, FRAMES);
  assert.ok(Math.abs(mean - 12.4) < 0.1, `${mean}`);
});

test("nine of LRU's eleven victims are the page of the next fault", () => {
  const { marks } = play(lru);
  const at = marks.flatMap((m, i) => (m.fault ? [i] : []));
  const evictions = at.filter((i) => marks[i].victim);
  assert.equal(evictions.length, 11);
  assert.equal(evictions.filter((i) => marks[i].victim === REFS[at[at.indexOf(i) + 1]]).length, 9);
});

test("OPT is the fewest on random strings", () => {
  let seed = 5;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let t = 0; t < 300; t++) {
    const refs = Array.from({ length: 16 }, () => "ABCDEF"[rnd(6)]).join("");
    const size = 2 + rnd(3);
    assert.equal(play(opt(refs), refs, size).faults, fewest(refs, size), refs);
  }
});

test("a game replays to the same end as the policy that chose it", () => {
  const { marks } = play(lru);
  assert.deepEqual(replay(marks.flatMap((m) => m.victim ?? [])), play(lru));
  assert.equal(replay([]).at, 4);
});
