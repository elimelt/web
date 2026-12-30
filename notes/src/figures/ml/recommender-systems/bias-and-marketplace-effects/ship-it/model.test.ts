import assert from "node:assert/strict";
import { test } from "node:test";
import { FIRST, drawLog, grade, label, models, old, random, read, round, truth } from "./model.ts";

const close = (a: number, b: number, e: number) => assert.ok(Math.abs(a - b) < e, `${a} is not within ${e} of ${b}`);

test("the recorded models are what the text says", () => {
  assert.equal(label.length, 899);
  close(truth.better, 14.57, 0.01);
  close(truth.worse, -1.0, 0.01);
  const differ = label.map((_, i) => i).filter((i) => models.better[i] !== old[i]);
  assert.equal(differ.length, 163);
  // The worse model leaves the old one at the same images, and is wrong at each.
  label.forEach((y, i) => {
    assert.equal(models.worse[i] !== old[i], models.better[i] !== old[i]);
    if (models.worse[i] !== old[i]) assert.notEqual(models.worse[i], y);
    else assert.equal(models.worse[i], models.better[i]);
  });
});

test("the estimate is the difference of two weighted averages", () => {
  const log = drawLog(0.2, 1000, random(7));
  for (const which of ["better", "worse"] as const) {
    const value = (choice: number[]) => log.reduce((s, r) => s + (r.shown === choice[r.image] && r.shown === label[r.image] ? 1 / r.p : 0), 0) / log.length;
    close(read(log, which).gain, 100 * (value(models[which]) - value(old)), 1e-9);
  }
});

test("on average the estimate is the truth", () => {
  const rand = random(1);
  for (const which of ["better", "worse"] as const) {
    let sum = 0;
    for (let k = 0; k < 1500; k++) sum += read(drawLog(0.2, 1000, rand), which).gain;
    close(sum / 1500, truth[which], 0.9); // about four standard errors
  }
});

test("two logs in five are blind at 5% and 1,000 rows, and at 1% and 5,000", () => {
  const rand = random(2);
  for (const [eps, n] of [[0.05, 1000], [0.01, 5000]]) {
    let blind = 0;
    for (let k = 0; k < 1500; k++) blind += Number(read(drawLog(eps, n, rand), "better").own.length === 0);
    close(blind / 1500, Math.exp((-n * eps * 163) / 8990), 0.05);
  }
});

test("a blind log gives both models the same estimate", () => {
  const rand = random(3);
  let seen = 0;
  for (let k = 0; k < 200; k++) {
    const log = drawLog(0.05, 1000, rand);
    const a = read(log, "better");
    if (a.own.length) continue;
    seen++;
    assert.ok(a.gain < 0);
    close(read(log, "worse").gain, a.gain, 1e-9);
  }
  assert.ok(seen > 50);
});

test("the first log is blind to a better model", () => {
  const r = round(FIRST, 0.05, 1000);
  assert.equal(r.which, "better");
  assert.equal(r.reading.own.length, 0);
  assert.equal(grade(r, "ship"), "luck");
  assert.equal(grade(r, "keep"), "wrong");
  assert.equal(grade(r, "unknown"), "right");
});
