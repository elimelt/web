import assert from "node:assert/strict";
import { test } from "node:test";
import { render } from "./render.ts";

test("Y stands straight above its shadow, and every line is drawn", () => {
  const svg = render(), [, x1, x2] = svg.match(/class="sh-left" d="M(\d+) \d+L(\d+) \d+"/)!;
  assert.equal(x1, x2);
  assert.doesNotMatch(svg, /NaN|undefined/);
});
