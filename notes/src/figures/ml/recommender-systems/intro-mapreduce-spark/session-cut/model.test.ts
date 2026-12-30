import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BINS, LIMITS, NEVER, PAIRS, SESSIONS } from "./model.ts";
import { START, cutLabel, svgInner, totalHtml } from "./render.ts";

const folder = new URL("../../../../../../content/ml/recommender-systems/intro-mapreduce-spark-shuffle-skew/", import.meta.url);
const recorded = JSON.parse(readFileSync(new URL("gaps.json", folder), "utf8"));

test("the figure holds what the script recorded", () => {
  assert.deepEqual(LIMITS, recorded.edges);
  assert.deepEqual(BINS, recorded.bins);
  assert.deepEqual(PAIRS, recorded.cuts.map((c: { pairs: number }) => c.pairs));
  assert.deepEqual(SESSIONS, recorded.cuts.map((c: { sessions: number }) => c.sessions));
});

test("one gap for each rating after a person's first", () => {
  // 5,976,479 ratings by 53,424 people.
  assert.equal(BINS.reduce((a, b) => a + b), 5976479 - 53424);
  assert.equal(SESSIONS[NEVER], 53424);
});

test("no cut at all agrees with the older count, adjacency with full_file_pairs.txt", () => {
  assert.equal(PAIRS[NEVER], 349458580);
  const old = readFileSync(new URL("full_file_pairs.txt", folder), "utf8");
  assert.match(old, new RegExp(`records ${PAIRS[0]}\\b`));
  assert.match(old, new RegExp(`multi ${SESSIONS[0]}\\b`));
});

test("the text's claims", () => {
  // The two rarest gap sizes, the extremes aside, lie on either side of 200.
  const inner = BINS.slice(1, NEVER - 2);
  const rarest = inner.map((n, i) => [n, i + 1]).sort((a, b) => a[0] - b[0]).slice(0, 2).map(([, i]) => i).sort((a, b) => a - b);
  assert.deepEqual(rarest, [START, START + 1]);
  for (const limit of [100, 1600]) assert.ok(Math.abs(PAIRS[LIMITS.indexOf(limit)] / PAIRS[START] - 1) < 0.1);
  assert.match(totalHtml(0), /23 million/);
  assert.match(totalHtml(START), /391,716 sessions, <b>151 million/);
  assert.match(totalHtml(NEVER), /349 million/);
});

test("every cut draws, with bars on both sides counted once", () => {
  for (let cut = 0; cut <= NEVER; cut++) {
    const svg = svgInner(cut);
    assert.equal((svg.match(/sc-in/g) ?? []).length, cut);
    assert.equal((svg.match(/sc-out/g) ?? []).length, NEVER - cut);
    assert.doesNotMatch(svg + cutLabel(cut), /NaN|undefined/);
  }
});
