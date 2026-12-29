import assert from "node:assert/strict";
import { test } from "node:test";
import { ALL, ITEMS, OPENING, bits, names, parse, settle } from "./model.ts";
import { parts } from "./render.ts";

// Independent reference: replay the taps. Every item a side changed is one
// "add" or "remove"; played one after the other on one cart, they give what the
// customer asked for.
function replay(start: number, phone: number, laptop: number): Set<string> {
  const cart = new Set(names(start));
  for (const side of [phone, laptop])
    for (const item of ITEMS) {
      const had = names(start).includes(item);
      const has = names(side).includes(item);
      if (had && !has) cart.delete(item);
      if (!had && has) cart.add(item);
    }
  return cart;
}

test("wanted is the replay of both sides' taps, for every state", () => {
  for (let s = 0; s <= ALL; s++)
    for (let p = 0; p <= ALL; p++)
      for (let l = 0; l <= ALL; l++) {
        const o = settle({ start: s, phone: p, laptop: l });
        assert.deepEqual(new Set(names(o.wanted)), replay(s, p, l));
        const wrote = Number(p !== s) + Number(l !== s);
        assert.equal(o.finds === "both", wrote === 2);
        // With at most one writer the clocks settle it, and rightly.
        if (wrote < 2) assert.ok(o.union === o.wanted && o.latest === o.wanted);
        // The union never loses an item that was wanted.
        assert.equal(o.wanted & ~o.union, 0);
      }
});

test("the same two copies, two right answers", () => {
  const a = settle(OPENING);
  const b = settle({ ...OPENING, start: bits(["book"]) });
  assert.deepEqual(names(a.wanted), ["book"]);
  assert.deepEqual(names(b.wanted), ["book", "pen", "mug"]);
  assert.equal(a.union, b.union);
  assert.deepEqual(names(a.latest), ["book", "mug"]);
});

test("no rule that sees only the copies is right for more than one start in general", () => {
  // Number of different right answers per pair of copies: one per item on which they differ, doubled.
  for (let p = 0; p <= ALL; p++)
    for (let l = 0; l <= ALL; l++) {
      const answers = new Set<number>();
      for (let s = 0; s <= ALL; s++) answers.add(settle({ start: s, phone: p, laptop: l }).wanted);
      const differ = names(p ^ l).length;
      assert.equal(answers.size, 2 ** differ);
    }
});

test("the last row names the device whose cart it shows", () => {
  for (const [state, name] of [["book / book, pen / book, mug", "the laptop’s"], ["book / book, pen / book", "the phone’s"], ["book / book / book, mug", "the laptop’s"], ["book / book / book", ""]])
    assert.match(parts(parse(state)).results, new RegExp(`Latest write<small>${name}</small>`));
});

test("parse", () => {
  assert.deepEqual(parse("book, pen / book / "), { start: 3, phone: 1, laptop: 0 });
});
