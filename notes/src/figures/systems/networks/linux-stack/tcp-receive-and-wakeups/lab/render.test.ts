import assert from "node:assert/strict";
import { test } from "node:test";
import { play, start, type Mode, type Move } from "./model.ts";
import { MAX_MOVES, ROWS, barred, body, readout } from "./render.ts";

test("every reachable order of six moves draws, and its message fits the state", () => {
  const moves: Move[] = ["a", "f", "w", "r", "d", "m"];
  for (const mode of ["level", "edge", "oneshot"] as Mode[]) {
    let orders = [""];
    for (let n = 0; n < 6; n++) {
      orders = orders.flatMap((o) => moves.filter((m) => !barred(play(mode, o).at(-1)?.after ?? start(mode), m, o)).map((m) => o + m));
      for (const o of orders) {
        const steps = play(mode, o);
        const s = steps.at(-1)!.after;
        const text = readout(steps, mode);
        assert.doesNotMatch(text, /undefined|NaN|nothing bytes|\b0 bytes/, `${mode} ${o}: ${text}`);
        if (/No event will report|from another thread/.test(text)) assert.ok(s.asleep && !s.listed && (s.queue > 0 || s.closed), `${mode} ${o}`);
      }
    }
  }
});

test("the drawing keeps its number of rows", () => {
  for (const o of ["", "a", "awrwawrwawrwawrwawrw", "a".repeat(MAX_MOVES)]) assert.equal(body("level", o).match(/<tr class/g)!.length, ROWS);
});

test("a wakeup shows on the ready list, and a loop shows how it ended", () => {
  assert.match(body("edge", "wa"), /rl-through/);
  assert.match(body("edge", "wa"), /took it off again/);
  assert.doesNotMatch(body("level", "wa"), /rl-through/);
  assert.match(body("edge", "afwd"), /3,000, 0</);
  assert.match(body("edge", "awd"), /3,000, EAGAIN</);
  assert.match(body("edge", "afwrr"), /fewer than the 2,000 it asked for/);
  assert.match(body("edge", "afwrrw"), /nothing else can arrive/);
});
