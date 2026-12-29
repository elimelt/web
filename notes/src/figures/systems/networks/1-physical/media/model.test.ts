import assert from "node:assert/strict";
import { test } from "node:test";
import { MEDIA, PER_KM, cat5e, freeSpace, length, overtaken, reach } from "./model.ts";
import { render as loss } from "./loss.ts";

const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} ${b}`);

test("the category 5e limit gives the table printed in TIA/EIA-568-B.2", () => {
  for (const [f, db] of [[0.772, 1.8], [1, 2.0], [4, 4.1], [8, 5.8], [10, 6.5], [16, 8.2], [20, 9.3], [25, 10.4], [31.25, 11.7], [62.5, 17.0], [100, 22.0]]) near(cat5e(f), db, 0.06);
});

test("free-space loss agrees with ITU-R P.525's form in MHz and km", () => {
  for (const f of [900, 2400, 28000]) for (const km of [0.01, 1, 1000]) near(freeSpace(f, km * 1000), 32.4 + 20 * Math.log10(f) + 20 * Math.log10(km), 0.06);
});

test("how far each medium gets before 30 dB are lost", () => {
  const at = (k: keyof typeof MEDIA) => length(reach(MEDIA[k].loss, 30));
  assert.deepEqual([at("radio"), at("cat6a"), at("cat5e"), at("coax"), at("multi"), at("single")], ["31 cm", "75 m", "137 m", "150 m", "13 km", "167 km"]);
});

test("the numbers in the text", () => {
  near(overtaken("cat6a"), 216, 1);
  near(overtaken("coax"), 466, 1);
  near(overtaken("single") / 1000, 885, 5);
  near(MEDIA.radio.loss(10), 60, 0.1);
  // One ten-thousandth at 1 m: a sphere of 12.6 m², of which the antenna catches 12.4 cm².
  near((4 * Math.PI) / ((299_792_458 / 2.4e9) ** 2 / (4 * Math.PI)), 10 ** (MEDIA.radio.loss(1) / 10), 1);
  near(MEDIA.radio.loss(1), 40, 0.1);
  near(MEDIA.radio.loss(10_000), 120, 0.1);
  near(100 * 10 ** (-MEDIA.cat6a.loss(10) / 10), 39.7, 0.1);
  near(MEDIA.radio.loss(20) - MEDIA.radio.loss(10), 6.02, 0.01);
  near(10 ** (PER_KM.cat6a / 100), 10200, 50);
  near(100 * 10 ** (-(84 * PER_KM.single) / 10), 3.1, 0.1);
});

test("the drawing is whole, and every crossing has its ring", () => {
  assert.doesNotMatch(loss(), /NaN|undefined|Infinity/);
  assert.equal(loss().match(/class="ml-cross"/g)?.length, loss().match(/class="ml-cable"/g)?.length);
});

test("Voyager 1 at one light-day, 8420 MHz", () => {
  const db = freeSpace(8420, 299_792_458 * 86_400);
  near(db, 319, 0.3);
  near(db / PER_KM.single, 1770, 5);
});
