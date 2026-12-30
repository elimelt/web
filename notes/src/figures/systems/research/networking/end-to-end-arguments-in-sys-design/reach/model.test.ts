import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32 as zlibCrc } from "node:zlib";
import { KINDS, LINE, PLACES, SPANS, carry, crc32, swapped, type Kind } from "./model.ts";
import { lineHtml, outcomeHtml, pathHtml } from "./render.ts";

const subsets: Kind[][] = [0, 1, 2, 3, 4, 5, 6, 7].map((m) => KINDS.filter((_, i) => m & (1 << i)));

test("the sum is zlib's CRC-32", () => {
  for (const s of ["", "123456789", LINE, swapped(LINE)]) assert.equal(parseInt(crc32(s), 16), zlibCrc(s));
});

test("the damaged line is another valid mode", () => {
  assert.equal(swapped(LINE), "mode = 0464;");
});

test("damage is noticed exactly when some check spans its place, first by the one that ends first", () => {
  for (const place of PLACES)
    for (const kinds of subsets) {
      const at = PLACES.indexOf(place);
      const over = SPANS.filter((s) => kinds.includes(s.kind) && s.from <= at && at <= s.to).sort((a, b) => a.to - b.to || b.from - a.from)[0];
      const t = carry(place, kinds);
      assert.equal(t.stored, over ? LINE : swapped(LINE), `${place} ${kinds}`);
      assert.equal(t.caught?.kind, over?.kind);
      assert.equal(t.caught?.from, over?.from);
      // Every enabled check is drawn once, and only the one that noticed saw a difference.
      assert.equal(t.verdicts.length, SPANS.filter((s) => kinds.includes(s.kind)).length);
      assert.equal(t.verdicts.filter((v) => v.start !== v.end).length, over ? 1 : 0);
      // Only the stretch of that check is passed twice.
      assert.deepEqual(t.seen.map((l) => l.length), PLACES.map((_, p) => (over && p >= over.from && p <= over.to ? 2 : 1)));
      assert.doesNotMatch(outcomeHtml(t, place, kinds), /undefined/);
    }
});

test("at MIT both cable checks agree, on two different sums", () => {
  const [one, two] = carry("gateway", ["cable"]).verdicts;
  assert.equal(one.start, one.end);
  assert.equal(two.start, two.end);
  assert.notEqual(one.start, two.start);
});

test("the last line drawn beside each place belongs to the trip that the outcome speaks of", () => {
  for (const place of PLACES)
    for (const kinds of subsets) {
      const t = carry(place, kinds);
      assert.equal(t.seen.at(-1)!.at(-1), t.stored);
      assert.match(outcomeHtml(t, place, kinds), new RegExp(t.stored.slice(7, 11)));
      // The damage shows where it was done, and after a repair no last line has it.
      assert.equal(t.seen[PLACES.indexOf(place)][0], swapped(LINE));
      if (t.caught) for (const l of t.seen) assert.equal(l.at(-1), LINE);
      assert.equal(pathHtml(t).split(lineHtml(swapped(LINE))).length - 1, t.seen.flat().filter((l) => l !== LINE).length);
    }
});
