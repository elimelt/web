import assert from "node:assert/strict";
import { test } from "node:test";
import { play, start, type Mode, type Move } from "./model.ts";
import { MAX_MOVES, ROWS, barred, body, readout } from "./render.ts";

test("every reachable order of six moves draws, and says something true", () => {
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
        if (/Nobody will look|from another thread/.test(text)) assert.ok(s.asleep && !s.listed && (s.queue > 0 || s.closed), `${mode} ${o}`);
      }
    }
  }
});

test("the drawing keeps its number of rows", () => {
  for (const o of ["", "a", "awrwawrwawrwawrwawrw", "a".repeat(MAX_MOVES)]) assert.equal(body("level", o).match(/<tr class/g)!.length, ROWS);
});
