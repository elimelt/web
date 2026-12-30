import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import shown from "./prices.json" with { type: "json" };
import { CHOICES, MOST, WAYS, YEAR, bytes, cost, half, memory, oneIn, place, time, type Way } from "./model.ts";
import { START, footHtml, render, rowsHtml } from "./render.ts";

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../../../../../content/systems/security/red-and-blue/guessing-passwords-experiments/${name}`, import.meta.url), "utf8"));
const close = (a: number, b: number) => assert.ok(Math.abs(a / b - 1) < 1e-9, `${a} and ${b}`);

test("the prices shown are the measured ones", () => {
  const { prices } = read("prices.json");
  assert.deepEqual(Object.keys(shown), Object.keys(prices));
  for (const w of WAYS) {
    assert.equal(shown[w.id].seconds, prices[w.id].fastest);
    assert.equal(shown[w.id].memory, prices[w.id].memory_bytes);
  }
});

test("times agree with those worked out in fractions by times.py", () => {
  const { seconds_for_half: other, possibilities } = read("times.json");
  for (const c of CHOICES) close(c.many, Number(possibilities[c.id]));
  for (const [key, seconds] of Object.entries(other)) {
    const [way, id, copies] = key.split(" ");
    close(half(way as Way, CHOICES.find((c) => c.id === id)!.many, Number(copies)), seconds as number);
  }
});

test("claims in the text", () => {
  const t = (way: Way, id: string, copies: number) => time(half(way, CHOICES.find((c) => c.id === id)!.many, copies));
  assert.equal(t("sha256", "pin", 1), "230 milliseconds");
  assert.equal(t("sha256", "words4", 1000), "9.6 days");
  assert.equal(t("scrypt", "words4", 1000), "22,000 years");
  assert.equal(t("scrypt", "common", 1), "32 minutes");
  assert.equal(t("sha256", "words6", 1000), "1.6 million years");
  assert.equal(t("argon2id", "words4", 1000), "1,200 years");
  assert.equal(Math.round(half("scrypt", 1, 1) / half("sha256", 1, 1) / 10_000), 85);
  assert.equal(Math.round(half("pbkdf2", 1, 1) / half("argon2id", 1, 1)), 8);
  assert.equal(oneIn(1e6), "10,000");
  assert.equal(oneIn(1e4), "100");
  // A mining machine's 200 trillion hashes a second in copies of our core, and their memory with scrypt.
  const copies = 200e12 * shown.sha256.seconds;
  assert.equal(copies.toPrecision(1), "9e+7");
  assert.equal(Math.round(memory("scrypt", copies) / 1e15), 12);
  // Fifty logins at once with scrypt.
  assert.equal(bytes(memory("scrypt", 50)), "6.3 GiB");
});

test("words for times and sizes", () => {
  assert.equal(time(1e-9), "under 1 ms");
  assert.equal(time(1), "1 second");
  assert.equal(time(90), "1.5 minutes");
  assert.equal(time(3600), "1 hour");
  assert.equal(time(YEAR * 2.24e4), "22,000 years");
  assert.equal(time(YEAR * 3.1e9), "3.1 billion years");
  assert.equal(time(YEAR * 2.2e23), "10^23 years");
  assert.equal(cost(4.54e-7), "0.45 µs");
  assert.equal(cost(0.386), "390 ms");
  assert.equal(bytes(2 ** 27), "128 MiB");
  assert.equal(bytes(1000 * 2 ** 27), "125 GiB");
});

test("every state draws, with nothing off the axis unmarked", () => {
  for (const w of WAYS)
    for (let power = 0; power <= MOST; power++) {
      const html = rowsHtml({ way: w.id, power }) + footHtml({ way: w.id, power });
      assert.ok(!/NaN|undefined|Infinity|width:-/.test(html));
      for (const c of CHOICES) {
        const p = place(half(w.id, c.many, 10 ** power));
        assert.ok(p.at >= 0 && p.at <= 1 && (p.off !== "" || (p.at > 0 && p.at < 1)));
      }
    }
  assert.ok(render().includes(rowsHtml(START)));
});
