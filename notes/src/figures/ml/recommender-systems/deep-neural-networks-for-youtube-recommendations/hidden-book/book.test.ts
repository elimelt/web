import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import book from "./book.json" with { type: "json" };

const note = "content/ml/recommender-systems/deep-neural-networks-for-youtube-recommendations";
const text = readFileSync(`${note}.mdx`, "utf8");
const { mean_min_max: m } = JSON.parse(readFileSync(`${note}-experiments/peek-results.json`, "utf8"));

test("the text says what the recorded reader and results say", () => {
  assert.equal(book.hidden, "Twilight (Twilight, #1)");
  assert.equal(book.rank_both, 1);
  assert.ok(text.includes(`${book.rank_before}rd`));
  const pct = (name: string) => `${Math.round(100 * m[name][0])}%`;
  assert.ok(text.includes(`${pct("both")} of the time with both sides and ${pct("before")} with only`));
  assert.ok(text.includes(`from ${pct("before_if_same")} to ${pct("both_if_same")}, and elsewhere from ${pct("before_if_not")} to ${pct("both_if_not")}`));
});
