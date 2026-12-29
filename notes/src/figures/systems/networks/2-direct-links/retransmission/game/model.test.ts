import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { OPENS, SETS, overtaking, single, windows } from "./choices.ts";
import { FLIGHT, TEXT, attack, config, moves, play, reading, start, type Move, type State } from "./model.ts";
import { verdictHtml } from "./render.ts";
import { run, text } from "../trace/render.ts";

// Written by search.py, which plays against the Python listing in the note.
const python = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/networks/2-direct-links/retransmission-experiments/search.json", import.meta.url), "utf8"));
const after = (c: ReturnType<typeof config>, line: string): State => line.split(", ").reduce((s, m) => play(s, m as Move, c), start(c));

test("breaks the same windows as the Python search, in as few moves", () => {
  for (const r of python.rows) {
    if (r.numbers > (r.broken ? 7 : 5)) continue; // eight letters are too few for eight numbers
    const c = config(r.numbers, r.send, r.receive);
    assert.equal(attack(start(c), c, r.flight).path?.length ?? null, r.moves, JSON.stringify(r));
  }
});

test("windows hold exactly when they add up to the numbers there are", () => {
  for (const r of python.rows) assert.equal(r.broken === null, r.send + r.receive <= r.numbers);
  for (const { config: c, states } of windows) assert.equal(!!states, c.send + c.receive <= c.numbers);
});

test("the counts on the page cover everything a reader can do", () => {
  for (const { config: c, states } of [...windows, ...single]) {
    if (states) assert.deepEqual(attack(start(c), c, FLIGHT), { path: null, states });
  }
});

test("every configuration that breaks has a line that breaks it", () => {
  for (const set of Object.values(SETS)) {
    for (const choice of set) {
      if (choice.states) continue;
      const path = attack(start(choice.config), choice.config).path!;
      const end = path.reduce((s, m) => {
        assert.ok(moves(s, choice.config).includes(m));
        return play(s, m, choice.config);
      }, start(choice.config));
      assert.match(verdictHtml(end, choice), /Broken/);
    }
  }
});

test("claims in the text", () => {
  assert.deepEqual(run().map(text), ["PAY", "PAY1", "PAY1", "PAY10", "PAY10", "PAY10", "PAY100"]);
  assert.equal(OPENS.single, 1);
  assert.equal(attack(start(single[1].config), single[1].config).path!.length, 6);
  assert.equal(after(single[1].config, "frame, timer, frame, ack, lose frame, ack").broken!.how, "forgot");
  assert.equal(after(config(4, 4, 1), "lose frame, frame, ack").broken!.how, "forgot");
  assert.deepEqual(after(config(4, 3, 3), "frame, frame, frame, timer, frame").broken, { how: "took", got: 0, place: 4 });
  assert.deepEqual(overtaking.map(({ config: c }) => attack(start(c), c).path!.length), [6, 9, 12]);
});

test("a frame that arrives early is held, then read in order", () => {
  const c = config(4, 2, 2);
  const s = after(c, "lose frame, frame");
  assert.deepEqual(reading(s), [{ place: 1, frame: 1, held: true }]);
  assert.equal(after(c, "lose frame, frame, timer, frame").expected, 2);
});

test("a careful link delivers the whole message", () => {
  for (const { config: c } of [...windows, ...single, ...overtaking]) {
    let s = start(c);
    while (s.frames.length || s.acks.length) s = play(s, s.frames.length ? "frame" : "ack", c);
    assert.equal(s.expected, TEXT.length);
  }
});
