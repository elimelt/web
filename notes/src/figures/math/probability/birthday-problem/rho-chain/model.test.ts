import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { chain, name } from "./model.ts";
import { render } from "./render.ts";

const reference = JSON.parse(readFileSync(new URL("../../../../../../content/math/probability/birthday-problem-experiments/chain.json", import.meta.url), "utf8"));

test("the chain is the one the Python script walks", () => {
  const c = chain("notes", 2);
  assert.deepEqual(c.names, reference.chain);
  assert.equal(c.entrance, reference.entrance);
  assert.equal(c.names[c.meeting], reference.met);
});

test("a name is the one Git gives", () => {
  assert.equal(name("2dd92ebfaf89", 40), "4e8d29fb5a47c8c41f2a0ecc79abf8920bc3fcd5");
});

test("the walkers meet inside the loop, and two files lead into it", () => {
  for (const start of ["notes", "git", "chain", "start", "collide"]) {
    const { names, entrance, meeting } = chain(start, 2);
    assert.ok(meeting >= entrance);
    assert.notEqual(names[entrance - 1], names.at(-1));
    assert.equal(name(names[entrance - 1], 2), names[entrance]);
    assert.equal(name(names.at(-1)!, 2), names[entrance]);
  }
});

test("the drawing holds every name", () => {
  const svg = render();
  assert.doesNotMatch(svg, /NaN|undefined/);
  for (const n of reference.chain) assert.ok(svg.includes(`>${n}</text>`));
});
