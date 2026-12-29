import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GAPS, parse, rows, search } from "./model.ts";

const expected: Record<string, { states: number; run: unknown[] | null }> = JSON.parse(readFileSync(new URL("./expected.json", import.meta.url), "utf8"));

test("same states and same verdicts as peterson.py", () => {
  assert.equal(Object.keys(expected).length, 16);
  for (const [gaps, want] of Object.entries(expected)) {
    const got = search(parse(gaps));
    assert.equal(got.states, want.states, gaps);
    assert.equal(got.run === null, want.run === null, gaps);
    if (got.run) assert.equal(got.run.length, want.run!.length, gaps);
  }
});

test("safe exactly when both threads fence after turn", () => {
  for (const gaps of Object.keys(expected)) {
    const f = parse(gaps);
    assert.equal(search(f).run === null, f.has("turn0") && f.has("turn1"), gaps);
  }
});

test("each run, replayed, obeys the machine and puts both inside", () => {
  for (const gaps of Object.keys(expected)) {
    const fences = parse(gaps);
    const { run } = search(fences);
    if (!run) continue;
    const memory = [0, 0, 0];
    const buffers: [number, number][][] = [[], []];
    const inside = [false, false];
    for (const s of run) {
      const mine = buffers[s.thread];
      if (s.what === "store") {
        // The fence belongs after the store before this one.
        if (s.place === 2 && fences.has(GAPS[s.thread * 2])) assert.equal(mine.length, 0);
        mine.push([s.place, s.value]);
      } else if (s.what === "arrive") {
        const [place, value] = mine.shift()!;
        assert.deepEqual([place, value], [s.place, s.value]);
        memory[place] = value;
      } else if (s.what === "load") {
        if (fences.has(GAPS[s.thread * 2 + 1])) assert.equal(mine.length, 0);
        assert.equal(s.value, mine.findLast(([p]) => p === s.place)?.[1] ?? memory[s.place]);
        if (s.place === 2 ? s.value === s.thread : s.value === 0) inside[s.thread] = true;
      }
    }
    assert.deepEqual(inside, [true, true], gaps);
    const shown = rows(run);
    assert.equal(shown.filter((r) => r.kind === "enters").length, 2);
    assert.deepEqual(shown.at(-1)!.memory, memory);
  }
});
