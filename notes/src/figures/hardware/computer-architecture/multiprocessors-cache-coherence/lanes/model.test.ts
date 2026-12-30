import assert from "node:assert/strict";
import { test } from "node:test";
import expected from "./traces.json" with { type: "json" };
import { BEATS, parse, press, run, type Trace } from "./model.ts";

const waits = (text: string) => {
  const { trace, withE } = parse(text);
  return run(trace, withE).filter((s) => s && s.wait !== ".").length;
};

test("states and waits match the message-by-message simulator on every trace of up to five accesses", () => {
  let n = 0;
  for (const [key, want] of Object.entries(expected)) {
    if (key === "pairs") continue;
    const [protocol, text] = key.split(" ");
    const { trace } = parse(text);
    const got = run(trace, protocol === "MESI").filter(Boolean).map((s) => s!.wait + s!.states.join("")).join("");
    assert.equal(got, want, key);
    n++;
  }
  assert.equal(n, 2 * (4 + 16 + 64 + 256 + 1024));
});

test("what the note says of the figure", () => {
  assert.equal(waits("0l0s1l1s0l0s1l1s"), 7);
  assert.equal(waits("0l0s1l1s0l0s1l1s!"), 8);
  assert.equal(waits("0s-1s-0s-1s-"), 4);
  assert.equal(waits("0s1s0s1s0s1s0s1s"), 8);
  assert.equal(waits("0s1l0s1l0s1l0s1l"), 8);
  assert.equal(waits("0l0s0l0s0l0s0l0s"), 1);
  assert.equal(waits("0l0s0l0s0l0s0l0s!"), 2);
});

test("a wait on the other core always takes something from it, and only then", () => {
  const all = Array.from({ length: 4 ** 5 }, (_, i) => [...i.toString(4).padStart(5, "0")].map((d) => ["0l", "0s", "1l", "1s"][Number(d)]).join(""));
  for (const text of all) {
    let before = ["I", "I"];
    const { trace } = parse(text);
    run(trace, true).forEach((s, i) => {
      if (!s) return;
      const o = 1 - trace[i]!.core;
      assert.equal(s.other, before[o] !== s.states[o], `${text} at ${i}`);
      before = s.states;
    });
  }
});

test("pressing goes round and takes the beat from the other core", () => {
  let t: Trace = parse("").trace;
  assert.equal(t.length, BEATS);
  t = press(t, 2, 0);
  assert.deepEqual(t[2], { core: 0, op: "load" });
  t = press(t, 2, 1);
  assert.deepEqual(t[2], { core: 1, op: "load" });
  t = press(t, 2, 1);
  assert.deepEqual(t[2], { core: 1, op: "store" });
  t = press(t, 2, 1);
  assert.equal(t[2], null);
});
