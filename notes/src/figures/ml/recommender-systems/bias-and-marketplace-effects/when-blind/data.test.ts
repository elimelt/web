import assert from "node:assert/strict";
import { test } from "node:test";
import { drawLog, random, read, truth } from "../ship-it/model.ts";
import { RATES, SIZES, find, settings, tally } from "./render.ts";

const close = (a: number, b: number, e: number) => assert.ok(Math.abs(a - b) < e, `${a} is not within ${e} of ${b}`);

test("every setting is recorded, against the same truth as the first figure", () => {
  assert.equal(settings.length, RATES.length * SIZES.length);
  for (const s of settings) {
    for (const m of ["better", "worse"] as const) {
      close(s[m].truth, truth[m], 0.01);
      close(s[m].differ.none, s[m].blind, 0.003);
      assert.equal(s[m].differ.blind, null);
      for (const k of ["ips", "snips", "dm", "dr", "differ"]) {
        const t = tally(s[m][k], m);
        assert.equal(t.right + t.wrong + t.none, 100);
        close(m === "better" ? t.right : t.wrong, 100 * s[m][k].yes, 1);
      }
    }
  }
});

test("the page's own estimator, on its own logs, agrees with the recorded ones", () => {
  const rand = random(11);
  for (const [eps, n] of [[0.05, 1000], [0.01, 5000], [0.2, 1000]]) {
    for (const m of ["better", "worse"] as const) {
      let [blind, yes, sum] = [0, 0, 0];
      const reps = 1200;
      for (let k = 0; k < reps; k++) {
        const r = read(drawLog(eps, n, rand), m);
        if (!r.own.length) [blind, sum] = [blind + 1, sum + r.gain];
        yes += Number(r.gain > 0) / reps;
      }
      const s = find(eps, n)[m];
      close(blind / reps, s.blind, 0.065);
      close(yes, s.ips.yes, 0.065);
      close(sum / blind, s.ips.blind!, 0.3);
    }
  }
});
