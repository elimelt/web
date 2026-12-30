import assert from "node:assert/strict";
import { test } from "node:test";
import { COUNT, matched, render } from "./render.ts";

test("both are matchings, the ends are free before, and the swap gains one", () => {
  const ends = (swapped: boolean) => matched(swapped).flatMap((i) => [i, i + 1]);
  for (const s of [false, true]) assert.equal(new Set(ends(s)).size, 2 * matched(s).length);
  assert.ok(!ends(false).includes(0) && !ends(false).includes(COUNT - 1));
  assert.equal(matched(true).length, matched(false).length + 1);
  assert.match(render(), /<b>2<\/b>.*<b>3<\/b>/s);
});
