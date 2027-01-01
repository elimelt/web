import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RACES, RATES, exact, races, type Setup } from "./model.ts";
import { MINUTES, view } from "./render.ts";

const reference = JSON.parse(readFileSync(new URL("../../../../../../content/math/probability/waiting-times-experiments/race.json", import.meta.url), "utf8")) as { rates: [number, number, number]; ages: boolean; fifths: number[][] }[];
const near = (a: number, b: number, tolerance: number, what = "") => assert.ok(Math.abs(a - b) < tolerance, `${what} ${a} is not ${b}`);
const every: Setup[] = [];
for (let a = RATES.min; a <= RATES.max; a++) for (let b = RATES.min; b <= RATES.max; b++) for (let c = RATES.min; c <= RATES.max; c++) for (const ages of [false, true]) every.push({ rates: [a, b, c], ages });

test("who wins each fifth agrees with SciPy's integrals", () => {
  for (const r of reference) exact(r).fifths.forEach((f, i) => f.forEach((v, j) => near(v, r.fifths[i][j], 0.002, `${r.rates} ${r.ages} fifth ${i} clock ${j}`)));
});

test("shares add up, and the mean lengths add up to the area under the curve", () => {
  for (const s of every) {
    const e = exact(s);
    near(e.wins.reduce((a, b) => a + b), 1, 1e-6);
    for (const f of e.fifths) near(f.reduce((a, b) => a + b), 1, 1e-9);
    // The mean of a wait is the integral of the chance that it isn't over.
    const mean = e.wins.reduce((m, w, i) => m + w * e.length[i], 0);
    const [a, b, c] = s.rates;
    const scale = 1 / (c * 0.9064024770554771);
    let area = 0;
    for (let t = 0.0005; t < 12; t += 0.001) area += 0.001 * Math.exp(-(a + b) * t - (s.ages ? (t / scale) ** 4 : c * t));
    near(mean, area, 2e-4);
  }
});

test("the drawn races follow the exact shares, and fit", () => {
  for (const s of every) {
    const drawn = races(s);
    const e = exact(s);
    assert.equal(drawn.length, RACES);
    e.wins.forEach((w, i) => {
      const got = drawn.filter((r) => r.winner === i).length / RACES;
      assert.ok(Math.abs(got - w) < 3.5 * Math.sqrt((w * (1 - w)) / RACES) + 0.01, `${s.rates} ${s.ages} clock ${i}: ${got} for ${w}`);
    });
    // No fifth of the drawing says something else than the bars below it.
    e.fifths.forEach((f, j) => f.forEach((v, i) => {
      const fifth = drawn.slice(j * 32, j * 32 + 32).filter((r) => r.winner === i).length;
      near(fifth, 32 * v, 6.5, `${s.rates} ${s.ages} fifth ${j} clock ${i}`);
    }));
    const longer = drawn.filter((r) => r.time > MINUTES).length;
    assert.ok(longer <= RACES * 0.2, `${s.rates} ${s.ages}: ${longer} races are cut off`);
    assert.doesNotMatch(Object.values(view(s)).join(" "), /NaN|Infinity|undefined/);
  }
});
