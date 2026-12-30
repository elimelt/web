import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SHAPES } from "./model.ts";
import { render } from "./render.ts";

interface Ref { steps: boolean; mean: number | null; sd: number | null; at: number[]; f: number[] }
const root = new URL("../../../../../../content/math/probability/", import.meta.url);
const scipy = JSON.parse(readFileSync(new URL("distributions-experiments/shapes.json", root), "utf8")) as Record<string, Ref>;
const page = readFileSync(new URL("distributions.mdx", root), "utf8");
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} is not ${b}`);

test("every drawing has the values, mean and standard deviation that SciPy gives", () => {
  assert.deepEqual(Object.keys(SHAPES).filter((k) => k !== "categorical").sort(), Object.keys(scipy).sort());
  for (const [name, ref] of Object.entries(scipy)) {
    const s = SHAPES[name];
    assert.equal(Boolean(s.steps), ref.steps, name);
    ref.at.forEach((x, i) => near(s.f(x), ref.f[i], `${name} at ${x}`));
    if (ref.mean === null) assert.equal(s.mean, undefined);
    else {
      near(s.mean!, ref.mean, `${name} mean`);
      near(s.sd!, ref.sd!, `${name} sd`);
    }
  }
});

test("each is drawn, inside its box, and used on the page", () => {
  for (const name of Object.keys(SHAPES)) {
    const svg = render(name);
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
    for (const [, v] of svg.matchAll(/[ML ](\d+\.?\d*) /g)) assert.ok(Number(v) <= 170);
    assert.ok(page.includes(`<Law of="${name}">`), name);
  }
});
