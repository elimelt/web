import assert from "node:assert/strict";
import test from "node:test";
import { phiNormal, windowStats, zForPhi } from "../Silences/model.ts";
import { gaps, starts } from "../Silences/render.ts";
import { FULL, movingSvg, replay, scoreHtml, SHAPES } from "./render.ts";

test("what the text says about the replay", () => {
  const at = (phi: number, floor = false) => {
    const r = replay({ phi, floor });
    return [r.alarms.length, r.here];
  };
  assert.deepEqual(at(8), [14, 11]);
  assert.deepEqual(at(16), [7, 6]);
  assert.deepEqual(at(8, true), [1, 1]);
  assert.equal(Math.round(replay({ phi: 8, floor: false }).quiet), 104);
  assert.equal(Math.round(replay({ phi: 8, floor: true }).quiet), 381);
});

test("the first long silence, by the window's own reckoning", () => {
  const stats = windowStats(starts, FULL);
  const k = gaps.findIndex((g, i) => i >= FULL && g > 150);
  assert.equal(Math.round(gaps[k]), 283);
  const phi = phiNormal(gaps[k], stats.mean[k], stats.sd[k]);
  assert.ok(phi > 12_500 && phi < 12_800, `${phi}`);
});

test("leaving out the gaps that raised an alarm, as Pekko does, makes more of them", () => {
  const z = zForPhi(8);
  const window = [...gaps.slice(0, FULL)];
  let alarms = 0;
  for (let k = FULL; k < gaps.length; k++) {
    const m = window.reduce((a, b) => a + b, 0) / FULL;
    const sd = Math.sqrt(window.reduce((a, b) => a + (b - m) ** 2, 0) / FULL);
    if (gaps[k] > m + z * sd) alarms++;
    else {
      window.push(gaps[k]);
      window.shift();
    }
  }
  assert.equal(alarms, 46);
});

test("draws one red mark for each alarm it counts", () => {
  for (let phi = 1; phi <= 16; phi++)
    for (const floor of [false, true]) {
      const r = replay({ phi, floor });
      const over = /ch-over" d="([^"]*)"/.exec(movingSvg(SHAPES[0], r))![1];
      assert.equal((over.match(/V/g) ?? []).length, r.here);
      assert.match(scoreHtml({ phi, floor }, r), new RegExp(`<b>${r.alarms.length}</b>`));
    }
});

test("three of the alarms were raised while the process was quiet", () => {
  const quiet = replay({ phi: 8, floor: false }).alarms.filter((k) => starts[k] < 180_000 || starts[k] >= 420_000).map((k) => Math.round(gaps[k]));
  assert.deepEqual(quiet, [107, 105, 104]);
});

test("a fixed line at 381 ms does as well as the detector with a minimum spread", () => {
  assert.equal([...gaps.slice(FULL)].filter((g) => g > 381).length, 1);
});
