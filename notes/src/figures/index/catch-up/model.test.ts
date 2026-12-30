import assert from "node:assert/strict";
import { test } from "node:test";
import { FREEZE, HIGH, LOW, late, recovery } from "./model.ts";
import { moved, render } from "./render.ts";

/** Serves requests one by one, in the order they arrive. */
function serve(load: number): { back: number; late: number } {
  const gap = 100 / load;
  let free = FREEZE; // nothing starts before the freeze is over
  for (let i = 0; ; i++) {
    const arrives = i * gap;
    if (free <= arrives + 1e-9) return { back: arrives, late: i };
    free += 1;
  }
}

test("every load agrees with a queue served request by request", () => {
  for (let load = LOW; load <= HIGH; load++) {
    const ran = serve(load);
    // They can differ by the last request, which arrives at most one gap away.
    assert.ok(Math.abs(ran.back - recovery(load)) <= 100 / load + 1e-6, `${load}%: ${ran.back} against ${recovery(load)}`);
    assert.ok(Math.abs(ran.late - late(load)) <= 1, `${load}%: ${ran.late} late against ${late(load)}`);
  }
});

test("the page's numbers", () => {
  assert.equal(Math.round(recovery(80)), 500);
  assert.equal(Math.round(recovery(95)), 2000);
  assert.match(render(), /0\.50 s/);
});

test("the first position is marked only once the slider has left it", () => {
  assert.match(render(), /data-part="first"[^>]* hidden><span>0\.5 s at 80%/);
  assert.equal(moved(80), false);
  assert.equal(moved(95), true);
});
