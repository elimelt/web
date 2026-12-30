import assert from "node:assert/strict";
import { test } from "node:test";
import { EDGES, SIZES, START, TRACES, shapes } from "./model.ts";

const area = (trace: number, lasts: number | null, reused?: boolean): number =>
  shapes(trace, lasts)
    .filter((s) => reused === undefined || s.reused === reused)
    .reduce((sum, s) => sum + s.w * s.h, 0);

test("every row's area is all of its tokens, wherever the line stands", () => {
  TRACES.forEach((t, i) => t.lasts.forEach((lasts) => assert.ok(Math.abs(area(i, lasts) - 1) < 1e-9)));
});

test("the blue area is the share that a replayed LRU cache reused", () => {
  assert.equal(SIZES[START], 64);
  TRACES.forEach((t, i) => t.lasts.forEach((lasts, k) => assert.ok(Math.abs(area(i, lasts, true) - t.replayed[k]) < 0.01, `${t.name} ${SIZES[k]}`)));
});

test("a block lasts until as many different tokens have gone by as fit in the memory", () => {
  // The same sum as reuse_window.py's, taken again from the drawn spread.
  TRACES.forEach((t, i) =>
    t.lasts.forEach((lasts, k) => {
      if (lasts === null) return;
      const steps = 20_000;
      let tokens = 0;
      let waited = 0;
      for (let n = 0; n < steps; n++) {
        const s = ((n + 0.5) / steps) * lasts;
        while (waited < EDGES.length - 2 && EDGES[waited + 1] < s) waited++;
        const sooner = t.share.slice(0, waited).reduce((a, b) => a + b, 0) + t.share[waited] * ((s - EDGES[waited]) / (EDGES[waited + 1] - EDGES[waited]));
        tokens += (t.rate * (t.full - sooner) * lasts) / steps;
      }
      const room = SIZES[k] * 8192;
      assert.ok(Math.abs(tokens / room - 1) < 0.02, `${t.name} ${SIZES[k]} GiB: ${tokens / room}`);
    }),
  );
});
