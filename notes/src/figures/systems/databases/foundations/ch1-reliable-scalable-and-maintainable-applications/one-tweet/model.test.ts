import assert from "node:assert/strict";
import { test } from "node:test";
import { FOLLOWERS_ON_AVERAGE, GOAL_SECONDS, LARGEST_ACCOUNT, SPECK, TWEETS_PER_SECOND, WRITES_PER_SECOND, blocks, reach, secondsFor } from "./model.ts";
import { render } from "./render.ts";

test("the page's numbers", () => {
  assert.equal(WRITES_PER_SECOND, 345_000);
  assert.equal(Math.round(secondsFor(LARGEST_ACCOUNT)), 87);
  assert.equal(reach(GOAL_SECONDS), 1_725_000);
  assert.equal(Math.round(300_000 / TWEETS_PER_SECOND), 65);
});

test("counting in average tweets instead of writes gives the same time", () => {
  const averageTweets = LARGEST_ACCOUNT / FOLLOWERS_ON_AVERAGE;
  assert.equal(averageTweets, 400_000);
  assert.ok(Math.abs(averageTweets / TWEETS_PER_SECOND - secondsFor(LARGEST_ACCOUNT)) < 1e-9);
});

test("areas are to scale: 4,600 specks to a block, and the blocks add up to the tweet", () => {
  assert.ok(Math.abs(SPECK * SPECK * TWEETS_PER_SECOND - 1) < 1e-9);
  const area = blocks(LARGEST_ACCOUNT).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(area * WRITES_PER_SECOND - LARGEST_ACCOUNT) < 1e-3);
});

test("each drawing has 87 blocks, five of them in time", () => {
  for (const svg of render().split("</svg>").slice(0, 2)) {
    assert.equal(svg.match(/"ot-late"/g)?.length, 82);
    assert.equal(svg.match(/ot-block/g)?.length, 5);
  }
});

test("as drawn, the blocks cover 400,000 times the area of the speck", () => {
  for (const svg of render().split("</svg>").slice(0, 2)) {
    const area = (cls: string): number =>
      [...svg.matchAll(new RegExp(`class="[^"]*${cls}[^"]*"[^>]*width="([^"]+)" height="([^"]+)"`, "g"))].reduce((sum, m) => sum + Number(m[1]) * Number(m[2]), 0);
    const ratio = (area("ot-late") + area("ot-block")) / area("ot-speck");
    assert.ok(Math.abs(ratio / 400_000 - 1) < 0.003, String(ratio));
  }
});
