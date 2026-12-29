import assert from "node:assert/strict";
import { test } from "node:test";
import { drawLog, random, read, truth } from "../ship-it/model.ts";
import { REPS, RATES, SIZES, find, settings, type Cell } from "./render.ts";

const close = (a: number, b: number, e: number) => assert.ok(Math.abs(a - b) < e, `${a} is not within ${e} of ${b}`);
const sum = (h: number[][]) => h.reduce((s, [, c]) => s + c, 0);
/** Share of logs in the bins above zero; bin 15 starts at 0. */
const above = (c: Cell) => [...c.blind, ...c.seen].filter(([i]) => i >= 15).reduce((s, [, k]) => s + k, 0) / REPS;

test("every histogram holds every log once", () => {
  assert.equal(settings.length, RATES.length * SIZES.length);
  for (const s of settings) {
    for (const m of ["better", "worse"] as const) {
      close(s[m].truth, truth[m], 0.01);
      for (const k of ["ips", "snips", "dm", "dr", "differ"]) {
        const c = s[m][k];
        close((sum(c.blind) + sum(c.seen)) / REPS, 1 - c.none, 1e-4);
        close(sum(c.blind) / REPS, k === "differ" ? 0 : s[m].blind, 1e-4);
        close(above(c), c.yes, 0.002);
      }
      close(s[m].differ.none, s[m].blind, 0.003);
    }
  }
});

test("the page's own estimator, on its own logs, agrees with the recorded ones", () => {
  const rand = random(11);
  for (const [eps, n] of [[0.05, 1000], [0.01, 5000], [0.2, 1000]]) {
    for (const m of ["better", "worse"] as const) {
      let [blind, yes] = [0, 0];
      const reps = 1200;
      for (let k = 0; k < reps; k++) {
        const r = read(drawLog(eps, n, rand), m);
        blind += Number(!r.own.length) / reps;
        yes += Number(r.gain > 0) / reps;
      }
      close(blind, find(eps, n)[m].blind, 0.065);
      close(yes, find(eps, n)[m].ips.yes, 0.065);
    }
  }
});
