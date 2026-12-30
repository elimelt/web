import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { KM, LINKS, NAMES, tree } from "./model.ts";
import { render, say } from "./render.ts";

const REF = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/networks/3-network/motivation-experiments/spanning.json", import.meta.url), "utf8"));

test("the same tree and the same worst detour as spanning.py, for every root", () => {
  NAMES.forEach((name, root) => {
    const t = tree(root);
    const want = REF[name];
    const pair = (i: number) => LINKS[i].map((v) => NAMES[v]).sort();
    assert.deepEqual(t.dark.map(pair).sort(), want.dark.sort(), name);
    const [km, a, b, path] = want.worst;
    assert.equal(Math.round(t.worst.km), km, name);
    assert.deepEqual(pair(t.worst.link), [a, b].sort(), name);
    const names = t.worst.path.map((v) => NAMES[v]);
    assert.deepEqual(names[0] === path[0] ? names : names.reverse(), path, name);
  });
});

test("four links are idle under every root, and Chicago does the least harm", () => {
  const harm = NAMES.map((_, root) => {
    const { dark, worst } = tree(root);
    assert.equal(dark.length, 4);
    return worst.km / KM[worst.link];
  });
  assert.equal(NAMES[harm.indexOf(Math.min(...harm))], "Chicago");
  assert.ok(Math.min(...harm) > 2.7);
});

test("the figure is finished before any script runs", () => {
  assert.match(render(), /504 km apart/);
  assert.match(render(), /9,070 km<\/b>, 18 times as far/);
});

test("what the note says about Chicago", () => {
  assert.match(say(NAMES.indexOf("Chicago")), /^Largest detour relative to distance: Atlanta to Washington, 873 km apart.*2,424 km<\/b>, 2\.8 times as far, through Indianapolis, Chicago and New York\.$/);
});
