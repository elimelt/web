import assert from "node:assert/strict";
import { test } from "node:test";
import run from "./inbox.json" with { type: "json" };
import { SENDERS, deliver, finish, missing, start, first, type State } from "./model.ts";

test("B's line and its permission match lamport.py after every number of messages", () => {
  for (const [took, want] of Object.entries(run.states)) {
    let s: State = finish(start());
    // Stop B from acting on the way, so that only the last state counts.
    SENDERS.forEach((from, i) => {
      for (let k = 0; k < Number(took[i]); k++) s = deliver({ ...s, bWrites: false }, from);
    });
    assert.deepEqual(s.line.map((x) => [x.stamp, x.name]), want.line);
    assert.equal(first(s) && !missing(s).length, want.may);
  }
});

const walk = (overtake: boolean) => {
  let clash = 0;
  let wrote = 0;
  const go = (s: State) => {
    if (s.bWrites) {
      wrote++;
      if (s.aWrites) clash++;
      return;
    }
    if (s.aWrites) go(finish(s));
    for (const from of SENDERS) for (let i = 0; i < (overtake ? s.links[from].length : Math.min(1, s.links[from].length)); i++) go(deliver(s, from, i));
  };
  go(start());
  return { clash, wrote };
};

test("in order B never writes beside A; with overtaking it can", () => {
  const ordered = walk(false);
  assert.ok(ordered.wrote > 0);
  assert.equal(ordered.clash, 0);
  assert.ok(walk(true).clash > 0);
});
