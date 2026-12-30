import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { WIDTHS, chance, fullBands, isPair, measured, pair, bandsOf } from "./model.ts";
import { fit } from "./render.ts";
import reference from "./reference.json" with { type: "json" };

const ids = Object.keys(reference.full).filter(isPair);

test("full bands match NumPy for every pair at every width", () => {
  assert.equal(ids.length, 4);
  for (const id of ids) for (let r = 1; r <= WIDTHS; r++) assert.equal(fullBands(pair(id).coins, r).length, reference.full[id][r - 1], `${id} at ${r}`);
});

test("the curve matches NumPy", () => {
  for (let r = 1; r <= WIDTHS; r++) reference.chance[r - 1].forEach((p, q) => assert.ok(Math.abs(chance(q / 20, bandsOf(r), r) - p) < 1e-8));
});

test("the curve is the share found among tossed coins", () => {
  // Every outcome of 3 bands of 4 coins, weighted by its probability.
  const J = 0.7;
  let p = 0;
  for (let toss = 0; toss < 1 << 12; toss++) {
    const s = toss.toString(2).padStart(12, "0");
    if ([0, 4, 8].some((i) => s.slice(i, i + 4) === "1111")) p += [...s].reduce((q, c) => q * (c === "1" ? J : 1 - J), 1);
  }
  assert.ok(Math.abs(p - chance(J, 3, 4)) < 1e-12);
});

test("coins and shares are those of the recorded file", () => {
  const file = new URL("../../../../../../content/algorithms/probabilistic/minhash-experiments/pairs.bin.gz", import.meta.url);
  assert.ok(existsSync(file));
  const raw = gunzipSync(readFileSync(file));
  const coins = (i: number) => Array.from({ length: 256 }, (_, t) => (raw[i * 36 + 4 + (t >> 3)] >> (t & 7)) & 1).join("");
  for (const id of ids) {
    assert.equal(coins(Number(id)), pair(id).coins);
    assert.ok(Math.abs(raw.readFloatLE(Number(id) * 36) - pair(id).J) < 0.0006);
  }
  for (const r of [4, 8, 16]) measured(r).forEach(([, share], q) => {
    let n = 0;
    for (let i = q * 100; i < q * 100 + 100; i++) if (fullBands(coins(i), r).length) n++;
    assert.equal(share, n / 100);
  });
});

test("what the text says about widths", () => {
  const widths = (id: string) => (isPair(id) ? Array.from({ length: WIDTHS }, (_, i) => i + 1).filter((r) => fullBands(pair(id).coins, r).length) : []);
  assert.deepEqual(widths("1599"), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  assert.deepEqual(widths("799"), [1, 2, 3, 4]);
  assert.ok(!widths("1202").includes(8) && widths("1200").includes(8));
  assert.equal(pair("1599" as never).coins.replaceAll("0", "").length, 195);
});

test("every size of band fits the same box, in coins of about one size", () => {
  for (let r = 1; r <= WIDTHS; r++) {
    const [columns, side] = fit(r);
    assert.ok(side >= 16 && side < 26, `${r}: ${columns} columns, ${side} coins to a side`);
  }
});
