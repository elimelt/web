import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { dots, HALF, middle, slower, stack, TRIES, VERSIONS } from "./model.ts";
import { drawing, FULL, NEAR, render, say } from "./render.ts";

const at = (name: string) => new URL(`../../../../../../../content/systems/security/red-and-blue/what-strangers-learn-experiments/${name}`, import.meta.url);
const raw = (version: string) =>
  gunzipSync(readFileSync(at(`times-${version}.csv.gz`)))
    .toString()
    .trim()
    .split("\n")
    .map((l) => l.split(","));

test("the figure's times are the medians of the recorded ones", () => {
  for (const v of VERSIONS) {
    const rows = raw(v);
    assert.equal(rows.length, 40);
    TRIES.forEach((n, step) => {
      const drawn = dots(v, step);
      rows.forEach((r, i) => {
        assert.equal(r.length, 1002);
        assert.equal(drawn[i].account, r[1] === "1");
        const own = r.slice(2, 2 + n).map((x) => Number(x) / 10);
        assert.ok(Math.abs(drawn[i].us - middle(own)) < 0.051, `${v} ${n} ${r[0]}`);
      });
    });
  }
});

test("the pairs agree with the count the recording script printed", () => {
  const runs = readFileSync(at("runs.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((r) => r.seed === 4);
  assert.equal(runs.length, 3);
  for (const r of runs) TRIES.forEach((n, step) => assert.ok(Math.abs(slower(dots(r.version, step)) - r.slower_with_account_of_400[n]) === 0, `${r.version} ${n}`));
});

test("what the text says of the figure", () => {
  const pairs = (v: "first" | "second" | "third", n: number) => slower(dots(v, TRIES.indexOf(n)));
  const gap = (v: "first" | "second" | "third") => {
    const all = dots(v, TRIES.indexOf(1000));
    return middle(all.slice(0, HALF).map((d) => d.us)) - middle(all.slice(HALF).map((d) => d.us));
  };
  assert.equal(pairs("first", 1), 400);
  assert.equal(pairs("second", 1), 273);
  assert.equal(pairs("second", 10), 295);
  assert.equal(pairs("second", 300), 400);
  assert.equal(pairs("third", 300), 235);
  assert.equal(pairs("third", 1000), 378);
  assert.ok(Math.abs(gap("first") - 1236) < 1);
  assert.ok(Math.abs(gap("second") - 8.2) < 0.3);
  assert.ok(Math.abs(gap("third") - 2.6) < 0.3);
});

test("every name is drawn or counted in the margin, at every state", () => {
  for (const v of VERSIONS)
    TRIES.forEach((_, step) => {
      const all = dots(v, step);
      const svg = drawing(v, step);
      const inside = all.filter((d) => d.us >= NEAR[0] && d.us <= NEAR[1]).length;
      const counted = [...svg.matchAll(/(\d+) further (left|right)/g)].map((m) => Number(m[1]));
      const beyond = all.filter((d) => d.us > FULL[1]).length;
      assert.equal(svg.split("<circle").length - 1, inside);
      assert.equal(inside + counted.reduce((a, b) => a + b, 0) - beyond, 40, `${v} ${step}`);
      assert.doesNotMatch(svg, /NaN|undefined/);
      assert.match(say(v, step), /of 400|all 400/);
      // Dots stay in their row.
      for (const m of svg.matchAll(/cy="([\d.]+)"/g)) assert.ok(Number(m[1]) > 92);
    });
  assert.match(render(), /273 of 400/);
});

test("stacked dots of one level keep their distance", () => {
  const xs = [5, 1, 1, 9, 5.5, 30, 1.2];
  const levels = stack(xs, 4);
  for (let i = 0; i < xs.length; i++) for (let j = 0; j < i; j++) if (levels[i] === levels[j]) assert.ok(Math.abs(xs[i] - xs[j]) >= 4);
});
