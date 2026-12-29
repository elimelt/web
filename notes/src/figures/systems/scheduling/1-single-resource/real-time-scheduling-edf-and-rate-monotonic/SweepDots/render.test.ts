import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { render, type Data } from "./render.ts";

const data: Data = JSON.parse(readFileSync(new URL("./dots.json", import.meta.url), "utf8"));
const sets = Object.values(data).flat();

test("the counts named in the text", () => {
  assert.equal(sets.length, 200);
  const rejected = sets.filter((s) => !s[0]);
  assert.equal(rejected.length, 88);
  assert.ok(rejected.every((s) => s[1] === 3));
  const cleared = sets.filter((s) => s[0] && s[1]);
  assert.equal(cleared.length, 28);
  assert.equal(cleared.filter((s) => s[1] < 3).length, 26);
  assert.equal(cleared.reduce((n, s) => n + s[1], 0), 34);
  assert.equal(data["0.9"].filter((s) => s[0]).length, 15);
  for (const u of ["0.7", "0.75", "0.8"]) assert.ok(data[u].every((s) => s[0]));
});

test("one dot per set and rule", () => {
  assert.equal(render(data).split('<i class="sd-').length - 1, 400 + 4);
});
