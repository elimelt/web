import assert from "node:assert/strict";
import { test } from "node:test";
import { pins } from "#lib/schematic.ts";
import { NAMES, symbol } from "./render.ts";

test("every symbol draws, and the letters stand at the right ends", () => {
  for (const n of NAMES) assert.doesNotMatch(symbol(n), /NaN|undefined/, n);
  // Upper lead first, as the letters are placed.
  assert.ok(pins("npn", [42, 38]).c[1] < pins("npn", [42, 38]).e[1]);
  assert.ok(pins("pnp", [42, 38]).e[1] < pins("pnp", [42, 38]).c[1]);
  assert.ok(pins("nmos", [42, 38]).d[1] < pins("nmos", [42, 38]).s[1]);
  assert.ok(pins("pmos", [42, 38]).s[1] < pins("pmos", [42, 38]).d[1]);
});
