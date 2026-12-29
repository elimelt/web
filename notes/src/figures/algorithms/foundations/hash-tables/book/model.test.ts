import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type Book, NAMES, SIZE, fill, fillInOrder, lost, moveUp, put, search, searchInOrder, tracks, walked } from "./model.ts";

const total = (b: Book) => b.reduce((s, n, i) => s + (n ? walked(n, i) : 0), 0);
const show = (b: Book) => b.map((n) => n ?? "-").join(" ");

test("150 random books agree with the Python reference", () => {
  // Written by hash-tables-experiments/test_linear_probing.py.
  const cases = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8"));
  for (const c of cases) {
    const b = fill(c.words);
    assert.deepEqual(b, c.table);
    assert.deepEqual(lost(b), []);
    const gapped = b.with(c.line, null);
    assert.deepEqual(lost(gapped).map((i) => gapped[i]), c.hidden);
    // The drawing's claim: as many names lost as lines begin at or pass that line.
    const over = tracks(b).filter(({ from, to }) => (c.line - from + SIZE) % SIZE < (to - from + SIZE) % SIZE);
    assert.equal(over.length, c.hidden.length);
    assert.deepEqual(moveUp(b, c.line).book, c.moved);
    const o = fillInOrder(c.words);
    assert.deepEqual(o, c.ordered);
    assert.equal(total(o), total(b));
    for (const name of [...c.words, ..."abcdefghijklmnop"]) assert.equal(searchInOrder(o, name).found, c.words.includes(name));
  }
});

test("what the text says about the book", () => {
  const b = fill(NAMES);
  const losses = Object.fromEntries(b.flatMap((n, i) => (n ? [[n, lost(b.with(i, null)).length]] : [])));
  assert.deepEqual(losses, { apple: 1, avocado: 2, cherry: 2, banana: 2, date: 1, blueberry: 1, fig: 1, grape: 0, lemon: 1, lime: 1, mango: 0 });
  const gapped = b.with(0, null);
  assert.deepEqual(lost(gapped), [1]);
  assert.deepEqual(lost(put(gapped, "apricot")!), []);
  const twice = put(gapped, "avocado")!;
  assert.equal(twice.filter((n) => n === "avocado").length, 2);
  const up = moveUp(b, 0);
  assert.equal(show(up.book), "avocado banana cherry date blueberry fig grape - - - - lemon lime mango - -");
  assert.deepEqual(up.stayed.map((i) => b[i]), ["cherry"]);
  const o = fillInOrder(NAMES);
  assert.equal(show(o), "apple avocado banana blueberry cherry date fig grape - - - lemon lime mango - -");
  assert.equal(search(b, "apricot").lines.length, 9);
  assert.equal(searchInOrder(o, "apricot").lines.length, 3);
  assert.equal(total(b), 12);
  assert.equal(total(o), 12);
});

test("a full book takes no more names, and searches in it end", () => {
  let b: Book = fill(NAMES);
  for (const n of ["pear", "plum", "peach", "papaya", "olive"]) b = put(b, n)!;
  assert.ok(b.every(Boolean));
  assert.equal(put(b, "kiwi"), null);
  assert.equal(search(b, "kiwi").found, false);
  assert.ok(tracks(b).length > 0);
});
