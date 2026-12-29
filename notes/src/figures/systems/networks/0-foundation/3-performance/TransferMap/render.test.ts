import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { START, bdp, nearer, faster, share, state, trip, type Transfer } from "./model.ts";
import { PLOT, dotsSvg, measured, placeAt, render, shadesSvg, spot, stripsHtml } from "./render.ts";

const lab = new URL("../../../../../../../content/systems/networks/0-foundation/performance-lab/", import.meta.url);
const json = (name: string) => JSON.parse(readFileSync(new URL(name, lab), "utf8"));
interface Run { rate_mbit: number; rtt_ms: number; trials: { mode: string; n: number; ms: number }[] }
const runs: Run[] = Object.values(json("map-runs.json"));

test("every dot is the median of five recorded runs", () => {
  let dots = 0;
  for (const c of runs) {
    const groups = new Map<string, number[]>();
    for (const t of c.trials) groups.set(`${t.mode} ${t.n}`, [...(groups.get(`${t.mode} ${t.n}`) ?? []), t.ms]);
    for (const [key, ms] of groups) {
      const [mode, n] = key.split(" ");
      assert.equal(ms.length, 5, `${c.rate_mbit} ${c.rtt_ms} ${key}`);
      const got = measured({ size: +n, rate: c.rate_mbit * 1e6, rtt: c.rtt_ms / 1e3, fresh: mode === "fresh" });
      assert.ok(Math.abs(got! * 1e3 - ms.sort((a, b) => a - b)[2]) < 0.001);
      dots++;
    }
  }
  assert.equal(runs.length, 9);
  assert.equal((dotsSvg(true) + dotsSvg(false)).match(/<circle/g)!.length, dots);
});

test("both upgrades of the opening transfer were measured too", () => {
  for (const t of [START, faster(START), nearer(START)]) assert.ok(Math.abs(measured(t)! / trip(t).time - 1) < 0.03);
});

test("a place on the map and its transfer lead back to each other", () => {
  for (const s of ["1 MB, 100 Mbit/s, 100 ms, new", "3 KB, 1 Gbit/s, 1 ms, open", "60 MB, 20 Mbit/s, 5 ms, new"]) {
    const t = state(s);
    const p = spot(t);
    assert.equal(p.off, false);
    const at = placeAt(p.x, p.y);
    assert.ok(Math.abs(at.product / bdp(t) - 1) < 1e-9 && Math.abs(at.size / t.size - 1) < 1e-9);
  }
  assert.equal(spot(state("5 GB, 1 Gbit/s, 100 ms, new")).off, true);
});

test("the half line runs where half the time is sending", () => {
  for (const fresh of [true, false]) {
    const d = shadesSvg(fresh).match(/class="tm-half" d="([^"]+)"/)![1];
    for (const [, x, y] of d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)) {
      const { product, size } = placeAt(+x, +y);
      if (size < 2e5) continue; // below this, single packets make steps finer than a tenth of a unit
      assert.ok(Math.abs(share({ size, rate: product * 8, rtt: 1, fresh }) - 0.5) < 0.01);
    }
  }
});

test("markup holds in every state, however odd", () => {
  const odd: Transfer[] = [];
  for (const size of [1, 1e3, 1e6, 1e10]) for (const rate of [1e4, 1e8, 1e12]) for (const rtt of [1e-5, 0.1, 10]) for (const fresh of [true, false]) odd.push({ size, rate, rtt, fresh });
  for (const t of odd) {
    const html = render(t);
    assert.doesNotMatch(html, /NaN|undefined|Infinity|e[+-]\d/, JSON.stringify(t));
    // No strip is longer than the first, which all share as their scale.
    for (const [, w] of stripsHtml(t).matchAll(/tm-time" style="width:([\d.]+)%/g)) assert.ok(+w <= 100);
  }
  assert.ok(render().length < 60_000);
  assert.ok(PLOT.side > 0);
});
