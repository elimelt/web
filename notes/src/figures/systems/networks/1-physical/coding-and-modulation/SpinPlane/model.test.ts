import assert from "node:assert/strict";
import { test } from "node:test";
import { Q, SIZES, chance, draws, half, receive, side } from "./model.ts";
import { misread, plane } from "./render.ts";

// The tail by plain integration, sharing nothing with Q.
const tail = (x: number) => {
  let s = 0;
  const h = 1e-3;
  for (let t = x + h / 2; t < x + 12; t += h) s += Math.exp((-t * t) / 2) * h;
  return s / Math.sqrt(2 * Math.PI);
};

test("Q agrees with integration", () => {
  for (const x of [0, 0.3, 1, 2, 3, 4]) assert.ok(Math.abs(Q(x) - tail(x)) < 2e-7, `${x}`);
});

test("every constellation has mean power 1", () => {
  for (const m of SIZES) {
    const xs = Array.from({ length: side(m) }, (_, k) => (2 * k - side(m) + 1) * half(m));
    const power = xs.reduce((s, x) => s + x * x, 0) / xs.length;
    assert.ok(Math.abs(power * (m === 2 ? 1 : 2) - 1) < 1e-12, `${m}`);
  }
});

test("simulated misreads agree with the closed form", () => {
  const n = 200_000, ds = draws(n, 99);
  for (const m of SIZES) for (const snr of [4, 8, 12, 16, 20, 24]) {
    const p = chance(m, snr);
    const got = receive(m, snr, 0, ds).filter((q) => q.wrong).length / n;
    assert.ok(Math.abs(got - p) < 4.5 * Math.sqrt((p * (1 - p)) / n) + 1e-5, `${m} at ${snr} dB: ${got} ${p}`);
  }
});

test("without noise a turn is harmless up to the angle where the first point crosses a line", () => {
  const ds = draws(4000, 3);
  const wrong = (m: 4 | 16 | 64, turn: number) => receive(m, 200, turn, ds).filter((q) => q.wrong).length;
  assert.equal(wrong(4, 44.9), 0);
  assert.ok(wrong(4, 46) > 0);
  // 16-QAM: corner (3,3) reaches the line at 2 when 3√2 cos(45° + a) = 2, a = 16.9°.
  assert.equal(wrong(16, 16.8), 0);
  assert.ok(wrong(16, 18) > 0);
  // 64-QAM: corner (7,7) reaches 6 at 7.7°.
  assert.equal(wrong(64, 7.6), 0);
  assert.ok(wrong(64, 9) > 0);
});

test("the text's numbers", () => {
  const ds = draws();
  const wrong = (m: 16 | 64, snr: number, turn: number) => receive(m, snr, turn, ds).filter((q) => q.wrong).length;
  assert.deepEqual([wrong(16, 16, 0), wrong(64, 16, 0), wrong(64, 22, 0)], [11, 389, 12]);
  assert.ok(wrong(16, 24, 0) === 0 && wrong(16, 24, 360) > 1200);
  assert.ok(Math.abs(half(64) / half(16) - 0.5) < 0.02);
});

test("every symbol is drawn, and as many diamonds as the count says", () => {
  for (const m of SIZES) for (const snr of [4, 16, 32]) for (const turn of [0, 360]) {
    const svg = plane({ m, snr, turn });
    const marks = (name: string) => (svg.match(new RegExp(`${name}" d="([^"]*)"`))![1].match(/M/g) ?? []).length;
    assert.equal(marks("sp-right") + marks("sp-wrong"), 1500);
    assert.equal(marks("sp-wrong"), Number(misread({ m, snr, turn }).match(/<b>([\d,]+)/)![1].replace(",", "")));
  }
});
