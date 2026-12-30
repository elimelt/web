import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { ALL, CHANCE, HALF, RUNS, runs, SPAN, tells, TRIES, VERSIONS, type Version } from "./model.ts";
import { drawing, label, render, say } from "./render.ts";

const at = (name: string) => new URL(`../../../../../../../content/systems/security/red-and-blue/what-strangers-learn-experiments/${name}`, import.meta.url);
const lines = (name: string) => readFileSync(at(name), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const middle = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
};
/** run, version, names; each name's recorded times in microseconds. */
const RAW = Array.from({ length: RUNS }, (_, i) =>
  gunzipSync(readFileSync(at(`times-${i + 1}.csv.gz`))).toString().trim().split("\n").map((l) => l.split(",")),
);
const recorded = (run: number, version: Version, n: number) =>
  RAW[run].filter((r) => r[0] === version).map((r) => ({ account: r[2] === "1", us: middle(r.slice(3, 3 + n).map(Number)) / 10 }));
const counts = (v: Version, n: number) => runs(v, TRIES.indexOf(n)).map((r) => r.pairs);
const telling = (v: Version, n: number) => counts(v, n).filter(tells).length;

test("every run is whole: 40 names, 20 with accounts, 500 times each, in every version", () => {
  assert.deepEqual(lines("runs.jsonl").map((r) => [r.run, r.tries]), Array.from({ length: RUNS }, (_, i) => [i + 1, 500]));
  for (const rows of RAW) {
    assert.equal(rows.length, 120);
    for (const r of rows) assert.equal(r.length, 503);
  }
});

test("places and pairs are those of the recorded times", () => {
  for (const v of VERSIONS)
    TRIES.forEach((n, step) =>
      runs(v, step).forEach((drawn, i) => {
        const names = recorded(i, v, n);
        const has = names.filter((d) => d.account).map((d) => d.us);
        const none = names.filter((d) => !d.account).map((d) => d.us);
        assert.equal(has.length, HALF);
        assert.equal(drawn.pairs, has.reduce((sum, a) => sum + none.filter((b) => b < a).length, 0));
        const zero = middle(none);
        [...has, ...none].forEach((us, k) => {
          const d = us - zero;
          const shown = [...drawn.has, ...drawn.none][k];
          if (d < SPAN[0]) assert.equal(shown, -999);
          else if (d > SPAN[1]) assert.equal(shown, 999);
          else assert.ok(Math.abs(shown - d) <= 0.2501);
        });
      }),
    );
});

test("the band of chance, against dealt labels", () => {
  assert.deepEqual([...CHANCE], [128, 272]);
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let outside = 0;
  for (let i = 0; i < 4000; i++) {
    const xs = Array.from({ length: 2 * HALF }, random);
    const pairs = xs.slice(0, HALF).reduce((sum, a) => sum + xs.slice(HALF).filter((b) => b < a).length, 0);
    outside += Number(tells(pairs));
  }
  assert.ok(outside / 4000 > 0.035 && outside / 4000 < 0.065, String(outside / 4000));
});

test("what the text says of the figure", () => {
  assert.ok(counts("first", 1).every((n) => n >= 375));
  assert.ok(counts("first", 3).every((n) => n === ALL));
  assert.equal(telling("second", 1), 0);
  assert.equal(telling("second", 10), 0);
  assert.deepEqual([Math.min(...counts("second", 10)), Math.max(...counts("second", 10))], [172, 235]);
  assert.equal(telling("second", 100), 2);
  assert.equal(telling("second", 300), 6);
  assert.equal(telling("second", 500), 7);
  assert.deepEqual([...counts("second", 500)].sort((a, b) => a - b), [280, 316, 340, 348, 355, 356, 399]);
  assert.deepEqual(counts("third", 500), [233, 209, 230, 228, 154, 253, 348]);
  assert.equal(telling("third", 500), 1);
});

test("what the text says of the gaps and of the parts", () => {
  const gaps = (v: Version) => RAW.map((_, i) => {
    const names = recorded(i, v, 500);
    return middle(names.filter((d) => d.account).map((d) => d.us)) - middle(names.filter((d) => !d.account).map((d) => d.us));
  });
  const second = gaps("second");
  assert.ok(Math.min(...second) > 7 && Math.max(...second) < 23.5);
  assert.ok(gaps("first").every((g) => g > 1200 && g < 1500));
  const parts = lines("parts.jsonl").map((r) => r.us_with_account_and_without);
  assert.equal(parts.length, RUNS);
  for (const p of parts) {
    const more = ([a, b]: number[]) => a - b;
    assert.ok(more(p.count_failure) >= 4 && more(p.count_failure) < 5.1);
    assert.ok(more(p.find) > 1.1 && more(p.find) < 1.35);
    assert.ok(more(p.note_failure) > 0 && more(p.note_failure) < 0.21);
  }
});

test("every name is drawn or counted at the edge, at every state", () => {
  for (const v of VERSIONS)
    TRIES.forEach((_, step) => {
      const svg = drawing(v, step);
      const ticks = [...svg.matchAll(/<line class="ra-(?:has|not)"/g)].length;
      const edge = [...svg.matchAll(/>(?:‹ (\d+)|(\d+) ›)</g)].reduce((sum, m) => sum + Number(m[1] ?? m[2]), 0);
      assert.equal(ticks + edge, 2 * HALF * RUNS, `${v} ${step}`);
      assert.doesNotMatch(svg + label(v, step), /NaN|undefined/);
      assert.match(say(v, step), /in (all 7|(none|\d) of the 7) runs/);
    });
  assert.match(render(), /in all 7 runs/);
});
