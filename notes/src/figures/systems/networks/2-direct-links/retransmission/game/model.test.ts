import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { OPENS, SETS, overtaking, single, windows, type SetName } from "./choices.ts";
import { FLIGHT, TEXT, attack, config, moves, play, reading, start, type Move, type State } from "./model.ts";
import { boardHtml, verdictHtml } from "./render.ts";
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
      assert.match(verdictHtml(end, choice), /Error/);
    }
  }
});

test("claims in the text", () => {
  assert.deepEqual(run().map(text), ["PAY", "PAY2", "PAY2", "PAY25", "PAY25", "PAY25", "PAY255"]);
  assert.equal(windows[OPENS.windows.at].label, "3,2");
  assert.equal(attack(start(single[0].config), single[0].config).path!.length, 6);
  assert.equal(after(single[0].config, "frame, timer, frame, ack, lose frame, ack").broken!.how, "forgot");
  assert.equal(after(config(4, 4, 1), "lose frame, frame, ack").broken!.how, "forgot");
  assert.deepEqual(after(config(4, 3, 2), "frame, frame, frame, timer, frame").broken, { how: "took", got: 0, place: 4 });
  const late = [2, 3, 4].map((n) => config(n, 1, 1, { overtake: true }));
  assert.deepEqual(late.map((c) => attack(start(c), c).path!.length), [6, 9, 12]);
  assert.deepEqual([python.rows.length, python.rows.filter((r: { broken: string | null }) => !r.broken).length], [204, 84]);
});

test("each figure opens on an error, reached by moves that were allowed", () => {
  for (const [set, { at, line }] of Object.entries(OPENS)) {
    const choice = SETS[set as SetName][at];
    const end = line.reduce((s, m) => {
      assert.ok(moves(s, choice.config).includes(m));
      return play(s, m, choice.config);
    }, start(choice.config));
    assert.match(verdictHtml(end, choice), /Error/);
  }
});

test("the board marks the pairs that add up to more than four", () => {
  const marks = [...boardHtml(windows, OPENS.windows.at).matchAll(/value="(\d),(\d)" class="ag-(safe|broken)" aria-pressed="(true|false)"/g)];
  assert.equal(marks.length, 16);
  for (const [, send, receive, mark, on] of marks) {
    assert.equal(mark, Number(send) + Number(receive) <= 4 ? "safe" : "broken");
    assert.equal(on, String(send === "3" && receive === "2"));
  }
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
