import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { START, balanceAt, bdp, nearer, faster, state, trip, type Transfer } from "./model.ts";
import { PLOT, dotsSvg, measured, movesSvg, placeAt, render, saysHtml, shadesSvg, spot, strays, stripsHtml } from "./render.ts";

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
  assert.equal((dotsSvg(true) + dotsSvg(false)).match(/<title>/g)!.length, dots);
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

test("the line runs where both upgrades save the same", () => {
  for (const fresh of [true, false]) {
    const d = shadesSvg(fresh).match(/class="tm-even" d="([^"]+)"/)![1];
    for (const [, x, y] of d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)) {
      const { product, size } = placeAt(+x, +y);
      if (size < 2e5) continue; // below this, single packets make steps finer than a tenth of a unit
      // The drawing rounds to a tenth of a unit, which can fall on either side of a packet's step.
      const near = [0.99, 1, 1.01].map((k) => balanceAt(size * k, fresh));
      assert.ok(product > 0.98 * Math.min(...near) && product < 1.02 * Math.max(...near), `${size} ${product} ${fresh}`);
    }
  }
});

test("markup holds in every state, however odd", () => {
  const odd: Transfer[] = [];
  for (const size of [1, 1e3, 1e6, 1e10]) for (const rate of [1e4, 1e8, 1e12]) for (const rtt of [1e-5, 0.1, 10]) for (const fresh of [true, false]) odd.push({ size, rate, rtt, fresh });
  for (const t of odd) {
    const html = render(t);
    assert.doesNotMatch(html, /NaN|undefined|Infinity|e[+-]\d/, JSON.stringify(t));
    // No strip is longer than the column, which is the scale they all share.
    for (const [, w] of stripsHtml(t).matchAll(/tm-time" style="width:([\d.]+)%/g)) assert.ok(+w <= 100);
  }
  assert.ok(render().length < 60_000);
  assert.ok(PLOT.side > 0);
});

test("the line parts the map: a faster link wins left of it, a shorter trip right of it", () => {
  for (const fresh of [true, false])
    for (let e = 3; e <= 8; e += 0.1)
      for (let b = 1; b <= 10; b += 0.05) {
        const t = { size: 10 ** e, rate: 8 * 10 ** b, rtt: 1, fresh };
        if (Math.abs(b - Math.log10(balanceAt(t.size, fresh))) < 1e-6) continue;
        assert.equal(trip(faster(t)).time < trip(nearer(t)).time, 10 ** b < balanceAt(t.size, fresh), `${e} ${b} ${fresh}`);
      }
  // What the text says of 100 Mbit/s and 100 ms: about 13 MB, eleven products.
  const [below, above] = [13e6, 14e6].map((size) => ({ ...START, size }));
  assert.ok(trip(faster(below)).time > trip(nearer(below)).time && trip(faster(above)).time < trip(nearer(above)).time);
});

test("every dot sits at its own place on the map", () => {
  for (const [, x, y, title] of (dotsSvg(true) + dotsSvg(false)).matchAll(/(?:cx="|d="M)([\d.]+)(?:" cy="| )([\d.]+)[^>]*><title>([^:]+):/g)) {
    const p = spot(state(`${title}, new`));
    assert.ok(Math.abs(p.x - +x) < 0.1 && Math.abs(p.y - +y) < 0.1, title);
  }
});

test("the two labels never meet or leave the map, and a mark beyond it is an arrow", () => {
  for (const size of [1, 1e6, 1e10])
    for (let r = 4; r <= 12; r += 0.25)
      for (const rtt of [1e-5, 0.1, 10]) {
        const places = [...movesSvg({ size, rate: 10 ** r, rtt, fresh: true }).matchAll(/<text x="([\d.]+)" y="([\d.]+)"/g)].map((m) => [+m[1], +m[2]]);
        const [a, b] = places;
        assert.ok(Math.abs(b[0] - a[0]) >= 95.8 || Math.abs(b[1] - a[1]) >= 31, `${size} ${r} ${rtt}`);
        for (const [x, y] of places) assert.ok(x >= PLOT.left + 45.9 && x <= PLOT.left + PLOT.side - 45.9 && y >= PLOT.top + 12.9 && y <= PLOT.top + PLOT.side - 17.9);
      }
  assert.doesNotMatch(movesSvg(START), /tm-out/);
  assert.equal(movesSvg(state("1 MB, 1 Gbit/s, 100 ms, new")).match(/tm-out/g)!.length, 1);
});

test("the line runs through no label, unless a label at the map's edge covers it", () => {
  for (const fresh of [true, false]) {
    const line = [...shadesSvg(fresh).match(/class="tm-even" d="([^"]+)V/)![1].matchAll(/([\d.]+) ([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
    for (let e = 3; e <= 8; e += 0.1)
      for (let b = 4; b <= 9; b += 0.1) {
        const drawn = movesSvg({ size: 10 ** e, rate: 10 ** b, rtt: 0.1, fresh });
        for (const [, back, x, y] of drawn.matchAll(/<rect( class="tm-covers")?[^>]*><(?:circle|path)[^>]*><text x="([\d.]+)" y="([\d.]+)"/g))
          if (!back) assert.ok(!line.some(([u, v]) => Math.abs(u - +x) < 46 && v > +y - 13 && v < +y + 18), `${e} ${b} ${fresh}`);
      }
  }
  assert.doesNotMatch(movesSvg(START), /tm-covers/);
});

test("where Linux took much longer, the figure says so and draws it", () => {
  const t = state("100 MB, 1 Gbit/s, 100 ms, open");
  assert.equal(strays(t), true);
  assert.match(saysHtml(t), /By the model it is busy with this transfer for <b>89%<\/b> of the time\. On Linux it was 23%\./);
  assert.match(stripsHtml(t), /Timed on Linux<\/span><span><b>3\.56 s/);
  assert.equal(strays(START), false);
  assert.doesNotMatch(stripsHtml(START), /Timed on Linux/);
  // The three paths of the text share one spot, one share and the same gains.
  for (const s of ["10 Mbit/s, 100 ms", "100 Mbit/s, 10 ms", "1 Gbit/s, 1 ms"]) {
    const same = state(`1 MB, ${s}, new`);
    assert.match(saysHtml(same), /125 KB<\/b>\. It is busy with this transfer for <b>66%<\/b> of the time\.$/);
    assert.match(stripsHtml(same), /, 1\.6× as fast[\s\S]*, 1\.5× as fast/);
  }
});

test("the opening transfer's strip marks its eight round trips", () => {
  const strip = stripsHtml(START).split("tm-strip")[1];
  assert.equal(strip.match(/<s /g)!.length, 8); // the eighth ends just before the last packets arrive
  assert.equal(stripsHtml(START).match(/<i /g)!.length > 7, true);
});
