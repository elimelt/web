import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import shown from "./prices.json" with { type: "json" };
import { CHOICES, MOST, WAYS, YEAR, bytes, cost, half, oneIn, place, rate, time, type Way } from "./model.ts";
import { START, footHtml, render, rowsHtml } from "./render.ts";

const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../../../../../content/systems/security/red-and-blue/guessing-passwords-experiments/${name}`, import.meta.url), "utf8"));
const close = (a: number, b: number) => assert.ok(Math.abs(a / b - 1) < 1e-9, `${a} and ${b}`);

test("the costs shown are the measured medians", () => {
  const { prices } = read("prices.json");
  assert.deepEqual(Object.keys(shown), Object.keys(prices));
  for (const w of WAYS) {
    assert.equal(shown[w.id].seconds, prices[w.id].seconds);
    assert.equal(shown[w.id].memory, prices[w.id].memory_bytes);
  }
});

test("times agree with those worked out in fractions by times.py", () => {
  const { seconds_for_half: other, possibilities } = read("times.json");
  for (const c of CHOICES) close(c.many, Number(possibilities[c.id]));
  for (const [key, seconds] of Object.entries(other)) {
    const [speed, id, cards] = key.split(" ");
    for (const w of WAYS.filter((w) => (w.id === "sha256") === (speed === "fast")))
      close(half(w.id, CHOICES.find((c) => c.id === id)!.many, Number(cards)), seconds as number);
  }
});

test("claims in the text", () => {
  const t = (way: Way, id: string, cards: number) => time(half(way, CHOICES.find((c) => c.id === id)!.many, cards));
  assert.equal(t("sha256", "words4", 1), "2.1 days");
  assert.equal(t("argon2id", "words4", 1), "5,800 years");
  assert.equal(t("argon2id", "common", 1), "500 milliseconds");
  assert.equal(t("sha256", "words6", 1), "350,000 years");
  assert.equal(t("sha256", "words6", 1000), "350 years");
  assert.equal(rate("sha256") / rate("scrypt"), 1e6);
  // The PIN at the top: one core of ours, half a million tries.
  assert.equal((1 / shown.sha256.seconds / 1e6).toFixed(1), "2.1");
  assert.equal((5e5 * shown.sha256.seconds).toFixed(2), "0.24");
  assert.equal(oneIn(1e6), "10,000");
  assert.equal(oneIn(1e4), "100");
  assert.equal(Math.round(shown.pbkdf2.seconds / shown.argon2id.seconds), 8);
  // Fifty logins at once.
  assert.equal(bytes(50 * shown.argon2id.memory), "950 MiB");
  assert.equal((50 * shown.scrypt.memory) / 2 ** 30, 6.25);
  const other = read("times.json");
  assert.equal(other.pbkdf2_a_second_from_fast, 8333);
  assert.ok(other.argon2id_a_second_from_bandwidth < rate("argon2id"));
  assert.equal(Math.round(other.argon2id_bytes_moved / 1e6), 100);
  assert.equal(other.leaked_passwords_per_start, 1240);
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
  assert.equal(bytes(19456 * 1024), "19 MiB");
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
