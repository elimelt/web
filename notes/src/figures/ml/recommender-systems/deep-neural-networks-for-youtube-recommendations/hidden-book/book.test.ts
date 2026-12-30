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
  assert.ok(text.includes(`${pct("five_before")} of the time from the five before and ${pct("both")} with the five after`));
  assert.ok(text.includes(`ten earlier ones it manages ${pct("ten_before")}`));
  assert.ok(text.includes(`from ${pct("five_before_if_same")} to ${pct("both_if_same")}`));
  assert.ok(text.includes(`stays at ${pct("both_if_not")}`) && pct("both_if_not") === pct("five_before_if_not"));
});
