import assert from "node:assert/strict";
import { test } from "node:test";
import { search } from "../../../../../../../content/systems/research/os-and-virtualization/xen-experiments/search.ts";
import { ATTACKS, CHECKS, attack, begin, checks, mapped, play, start, turn, won } from "./game.ts";
import type { Frame } from "./game.ts";
import { framesHtml, noteHtml, render } from "./render.ts";

test("with all four checks on, no sequence of moves reaches frame 3", () => {
  let boards = 0;
  const { steps, states } = search(null, {
    // Read-only entries for your own frames add nothing but boards; search.ts tries those too.
    readOnly: false,
    each: (all: Frame[]) => {
      boards++;
      for (const [n, f] of all.entries()) {
        assert.ok(!(f.table && f.writable), "a frame has uses of one kind");
        assert.equal(f.writable, mapped(all, n, true), "Xen's count is the true one");
      }
    },
  });
  assert.equal(steps, null);
  assert.equal(boards, states - 1);
});

for (const off of CHECKS) {
  test(`without ${off}, the printed attack is a shortest one`, () => {
    assert.equal(search(off).steps, ATTACKS[off].length);
    const g = attack(off);
    assert.ok(won(g.all) && g.steps.length === ATTACKS[off].length);
    // The missing check is the one that stops this attack.
    let h = begin(null);
    for (const m of ATTACKS[off]) if (!h.refused) h = turn(h, m);
    if (off === "scan") assert.match(noteHtml(h), /Refused by check 4:<\/b> frame 1 holds a word that breaks check 1/);
    else assert.equal(h.refused?.check, off);
  });
}

test("only the first attack asks Xen for frame 3", () => {
  const asks = CHECKS.filter((off) => attack(off).steps.some((s) => s.how === "ask" && s.move.do === "write" && s.move.entry?.frame === 3));
  assert.deepEqual(asks, ["owner"]);
});

test("a refused request changes nothing", () => {
  // The scan admits word 0 before it refuses word 1.
  const all = play(play(play(start(), { do: "write", frame: 1, word: 0, entry: { frame: 2, write: true } }, checks(null)), { do: "write", frame: 1, word: 1, entry: { frame: 3, write: false } }, checks(null)), { do: "write", frame: 0, word: 0, entry: null }, checks(null));
  const g = turn({ ...begin(null), all }, { do: "register", frame: 1 });
  assert.equal(g.refused?.check, "owner");
  assert.deepEqual(g.all, all);
});

test("a frame can't point at itself writable when it is registered", () => {
  let g = begin(null);
  g = turn(g, { do: "write", frame: 1, word: 0, entry: { frame: 1, write: true } });
  g = turn(g, { do: "write", frame: 0, word: 0, entry: null });
  g = turn(g, { do: "register", frame: 1 });
  assert.equal(g.refused?.check, "writable");
});

test("the board says what the model did", () => {
  assert.match(render(), /Frame 3 is mapped after 2 steps/);
  assert.match(noteHtml(begin("writable")), /Check 2 is off/);
  assert.match(noteHtml(attack("writable")), /after 2 steps\.<\/b> No shorter attack exists/);
  assert.match(framesHtml(attack("writable")), /data<br>exposed/);
  assert.match(noteHtml(turn(begin("writable"), { do: "write", frame: 0, word: 1, entry: { frame: 3, write: false } })), /Refused by check 1/);
});
