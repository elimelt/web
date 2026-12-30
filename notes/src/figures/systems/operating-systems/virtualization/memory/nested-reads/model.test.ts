import assert from "node:assert/strict";
import { test } from "node:test";
import { ROOTS, WALKS, fresh, repeats, times } from "./model.ts";

const slot = (address: number, level: number) => Number((BigInt(address) >> BigInt(12 + 9 * (level - 1))) & 511n) * 8;

test("every read follows from the one before it, in both tables", () => {
  for (const w of WALKS) {
    assert.equal(w.reads.length, 24);
    let guestTable = ROOTS.guest;
    for (let c = 0; c < 5; c++) {
      const gpa = c < 4 ? guestTable + slot(w.va, 4 - c) : w.gpa;
      let hostTable = ROOTS.host;
      for (let r = 0; r < 4; r++) {
        const read = w.reads[c * 5 + r];
        assert.deepEqual([read.who, read.level, read.at], ["host", 4 - r, hostTable + slot(gpa, 4 - r)]);
        hostTable = read.leads;
      }
      const found = hostTable + (gpa % 4096);
      if (c === 4) assert.equal(found, w.hpa);
      else {
        const read = w.reads[c * 5 + 4];
        assert.deepEqual([read.who, read.level, read.at], ["guest", 4 - c, found]);
        guestTable = read.leads;
      }
    }
    assert.equal(guestTable + (w.va % 4096), w.gpa);
    assert.match(w.text, /^found: /);
  }
});

test("the text's counts", () => {
  assert.deepEqual([0, 1, 2].map(fresh), [13, 2, 6]);
  assert.equal(repeats(0).filter((r) => !r).length, 13);
  assert.equal(WALKS[1].va - WALKS[0].va, 4096);
  assert.deepEqual([0, 1, 2].map((i) => times(0, i)), [5, 5, 4]);
  // The two that the next page needs: the guest's last entry and the host's for the page.
  assert.deepEqual(WALKS[1].reads.filter((_, i) => !repeats(1)[i]).map((r) => `${r.who} ${r.level}`), ["guest 1", "host 1"]);
  assert.equal(WALKS[1].reads[19].at - WALKS[0].reads[19].at, 8);
  // Two sizes of table give (n + 1)(m + 1) - 1 reads.
  assert.equal(5 * 5 - 1, 24);
});
