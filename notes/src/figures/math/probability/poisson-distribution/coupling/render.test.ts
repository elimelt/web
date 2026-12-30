import assert from "node:assert/strict";
import { test } from "node:test";
import { P, pieces, render } from "./render.ts";

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-12, `${a} is not ${b}`);

test("each cut has the right lengths, and they differ on p(1 - e^-p) of the stretch", () => {
  for (let p = 0.01; p <= 1; p += 0.01) {
    const { coin, poisson, differ } = pieces(p);
    const length = (cut: typeof coin, value: string) => cut.filter((c) => c.value === value).reduce((s, c) => s + c.to - c.from, 0);
    near(length(coin, "1"), p);
    near(length(poisson, "0"), Math.exp(-p));
    near(length(poisson, "1"), p * Math.exp(-p));
    near(length(poisson, "2+"), 1 - (1 + p) * Math.exp(-p));
    assert.ok(poisson.every((c) => c.to >= c.from));
    // Walk along the stretch and compare the two numbers.
    let apart = 0;
    const at = (cut: typeof coin, u: number) => cut.find((c) => u >= c.from && u < c.to)?.value;
    for (let i = 0; i < 2000; i++) apart += Number(at(coin, (i + 0.5) / 2000) !== at(poisson, (i + 0.5) / 2000));
    assert.ok(Math.abs(apart / 2000 - differ) < 0.002);
    near(differ, p * (1 - Math.exp(-p)));
    assert.ok(differ <= p * p);
  }
  assert.equal(pieces(P).differ.toFixed(3), "0.197");
  assert.doesNotMatch(render(), /NaN/);
});
