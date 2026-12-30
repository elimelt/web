import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decode, huffman } from "./model.ts";
import { LETTERS, PROGRAM, WIDTH } from "./render.ts";

const reference: { message: number[]; lengths: [number, number][] }[] = JSON.parse(readFileSync(new URL("reference.json", import.meta.url), "utf8"));

test("code lengths match huffman_reference.py, and messages read back", () => {
  for (const { message, lengths } of reference) {
    const code = huffman(message);
    assert.deepEqual(code.rows.map((r) => [r.symbol, r.code.length]).sort((a, b) => a[0] - b[0]), lengths);
    const word = new Map(code.rows.map((r) => [r.symbol, r.code]));
    assert.deepEqual(decode(code, message.map((s) => word.get(s)).join("")), message);
    if (lengths.length > 1) assert.ok(code.floor <= code.bits + 1e-9 && code.bits < code.floor + message.length);
  }
});

test("the text's numbers, and codewords that fit the drawing", () => {
  const letters = huffman<string>(LETTERS), counts = huffman<number>(PROGRAM);
  assert.equal(letters.symbols, 309);
  assert.deepEqual([letters.bits, counts.bits], [1221, 662]);
  assert.equal(counts.rows[0].symbol, 1);
  assert.equal(counts.rows[0].count, 197);
  assert.equal(counts.rows[0].surprise.toFixed(2), "0.65");
  // A reader's counts can need longer codewords; those run on, at the same scale.
  for (const r of [...letters.rows, ...counts.rows]) assert.ok(r.code.length <= WIDTH && r.surprise <= WIDTH);
});
