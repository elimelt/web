import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { arrows, lead, peak } from "./rc.ts";

const NOTE = "content/hardware/signal-conditioning/lecture-notes/lecture-6";

test("the output printed under divider.py is recorded, and the figure agrees with it", () => {
  const out = readFileSync(`${NOTE}-experiments/divider.txt`, "utf8").trim();
  assert.ok(readFileSync(`${NOTE}.mdx`, "utf8").includes(out));
  const [gain, angle] = out.split("\n")[3].split(" ").map(Number);
  assert.ok(Math.abs(peak(arrows(1000).c) - gain) < 1e-12);
  assert.ok(Math.abs(lead(arrows(1000).c) - angle) < 1e-9);
});
