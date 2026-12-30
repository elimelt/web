import assert from "node:assert/strict";
import { test } from "node:test";
import { STRIP, WIDTH, fullest, mayBeBlank, run, runs } from "./model.ts";
import { START, statusText } from "./render.ts";

let seed = 7;
const random = (n: number) => {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
  return Math.floor((seed / 2 ** 32) * n);
};

test("a slot may go blank exactly when no window over it is all taken", () => {
  for (let k = 0; k < 2000; k++) {
    const strip = Array.from({ length: 60 }, () => random(16) > 0);
    const slot = random(60);
    if (!strip[slot]) continue;
    let full = false;
    for (let at = Math.max(0, slot - WIDTH + 1); at <= slot && at + WIDTH <= 60; at++) full ||= strip.slice(at, at + WIDTH).every(Boolean);
    assert.equal(mayBeBlank(strip, slot), !full);
    assert.equal(strip.slice(fullest(strip, slot), fullest(strip, slot) + WIDTH).every(Boolean), full);
  }
});

test("the strip: 35 of 40 slots taken, and marks only in the run of 18", () => {
  assert.equal(STRIP.length, 40);
  assert.equal(STRIP.filter(Boolean).length, 35);
  const marked = STRIP.flatMap((t, i) => (t && !mayBeBlank(STRIP, i) ? [i] : []));
  assert.equal(marked.length, 18);
  assert.equal(run(STRIP, START)[1] - run(STRIP, START)[0] + 1, 18);
  assert.match(statusText(START), /tombstone/);
});

// A whole table of 64 slots: does the rule keep every key within reach?
function lostKeys(rule: (strip: boolean[], slot: number) => boolean, markIsTaken = true): number {
  const m = 64;
  const slots: (number | null | "mark")[] = Array(m).fill(null);
  const homes = new Map<number, number>();
  const windows = (home: number) => [0, 16, 48, 32].map((s) => Array.from({ length: WIDTH }, (_, k) => (home + s + k) % m));
  const find = (key: number) => {
    for (const w of windows(homes.get(key)!)) {
      const at = w.find((i) => slots[i] === key);
      if (at !== undefined) return at;
      if (w.some((i) => slots[i] === null)) return -1;
    }
    return -1;
  };
  let lost = 0;
  let next = 1;
  for (let step = 0; step < 3000; step++) {
    if (homes.size < 54) {
      homes.set(next, random(m));
      const at = windows(homes.get(next)!).flat().find((i) => slots[i] === null || slots[i] === "mark")!;
      slots[at] = next++;
    } else {
      const key = [...homes.keys()][random(homes.size)];
      const at = slots.indexOf(key);
      // Three copies in a row, so that runs go on past the end of the table.
      const taken = slots.map((s) => s !== null && (markIsTaken || s !== "mark"));
      slots[at] = rule([...taken, ...taken, ...taken], m + at) ? null : "mark";
      homes.delete(key);
    }
    for (const key of homes.keys()) if (find(key) < 0) lost++;
    if (lost) break;
  }
  return lost;
}

test("with the rule no key is ever lost, and without marks some are", () => {
  assert.equal(lostKeys(mayBeBlank), 0);
  assert.ok(lostKeys(() => true) > 0);
  // A run goes on past a mark; ending it there would lose keys.
  assert.ok(lostKeys(mayBeBlank, false) > 0);
});

test("the lengths printed over the strip", () => {
  assert.deepEqual(runs(STRIP), [0, 4, 0, 10, 0, 18, 0, 3, 0]);
});
