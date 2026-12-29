import assert from "node:assert/strict";
import { test } from "node:test";
import { API, EVENTS, STORE, lead, run } from "./model.ts";

test("hybrid time is never ahead of the fastest clock or behind the server's own", () => {
  assert.ok(EVENTS.length >= 40);
  for (let e = -30; e <= 30; e++) {
    const top = Math.max(API, STORE, e);
    for (const l of run(e)) {
      assert.ok(lead(l) <= top);
      assert.ok(lead(l) >= [API, e, STORE][l.server]);
    }
  }
});

test("a fast clock moves the others by its own error, less travel time; a slow one moves nobody", () => {
  const most = (e: number, server: number) => Math.max(...run(e).filter((l) => l.server === server).map(lead));
  assert.deepEqual([most(20, 0), most(20, 1), most(20, 2)], [17, 20, 18]);
  const others = (e: number) => run(e).filter((l) => l.server !== 1).map(lead);
  assert.deepEqual(others(-30), others(-6));
  assert.equal(Math.max(...others(-30)), 0);
});
