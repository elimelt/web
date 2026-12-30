// The markup at the states the note talks about, and the recorded data against the runs that made it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CLAIM, resultHtml as claim, swap } from "./claim-search/render.ts";
import { RIGHT, parse, parts, scores, top } from "./index/model.ts";
import { ordinal } from "./index/words.ts";
import { resultHtml as length } from "./long-abstracts/render.ts";
import strips from "./long-abstracts/strips.json" with { type: "json" };
import { CLAIMS } from "./which-search/render.ts";

const results = JSON.parse(readFileSync(new URL("../../../../../../content/ml/nlp/reading/information-retrieval-experiments/results.json", import.meta.url), "utf8"));
const place = (r: { place: string }) => /<b>(.*?)<\/b>/.exec(r.place)![1];

test("the claim and its swaps", () => {
  assert.equal(place(claim(CLAIM)), "74th");
  assert.equal(place(claim(swap("Bcl2>BCL-2"))), "2nd");
  assert.equal(place(claim(swap("tumors>leukemia"))), "9th");
  assert.equal(place(claim(swap("Bcl2>BCL-2;tumors>leukemia"))), "1st");
  assert.equal((claim(CLAIM).rows.match(/<li/g) ?? []).length, 5);
});

test("odd input", () => {
  assert.equal(place(claim("")), "Not found.");
  assert.match(claim("zebra tumors").note, /zebra/);
  assert.doesNotMatch(claim("<b>x tumors").note, /<b>/);
  assert.equal((claim("tumors ".repeat(40)).rows.match(/cs-right/g) ?? []).length, 1);
});

test("length and repeats", () => {
  assert.equal(place(length(1.2, 0)), "8th");
  assert.equal(place(length(1.2, 1)), "1st");
  for (const b of [0, 0.4, 1]) assert.equal(place(length(0, b)), "3rd");
  // every abstract the sliders can show has its marks
  for (let k = 0; k <= 30; k++) for (let b = 0; b <= 20; b++) length(k / 10, b / 20);
});

test("marks are as many as the postings say", () => {
  const q = parse("Statins increase blood cholesterol.");
  for (const [doc, marks] of Object.entries(strips.marks)) assert.deepEqual(marks.map((m) => m.length), parts(q, Number(doc)).map((p) => p.tf));
  assert.ok(String(RIGHT["1100"]) in strips.marks);
});

test("no setting of k1 and b brings the Bcl2 abstract above 41st", () => {
  const q = parse(CLAIM);
  let best = Infinity;
  for (let k = 0; k <= 30; k++)
    for (let b = 0; b <= 20; b++) {
      const s = scores(q, k / 10, b / 20);
      best = Math.min(best, s.filter((x) => x > s[RIGHT["1088"]]).length + 1);
    }
  assert.equal(best, 41);
  assert.equal(top(scores(q), 1).length, 1);
});

test("the four claims use the ranks of the benchmark run", () => {
  for (const c of CLAIMS) {
    const run = results.per_query.find((r: { query: string }) => r.query === c.claim);
    assert.deepEqual([c.words, c.vectors], [run.bm25_rank, run.dense_rank]);
  }
});

test("ordinals", () => assert.deepEqual([1, 2, 3, 11, 22, 113, 4676].map(ordinal), ["1st", "2nd", "3rd", "11th", "22nd", "113th", "4,676th"]));
