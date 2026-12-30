import assert from "node:assert/strict";
import { test } from "node:test";
import opening from "./opening.json" with { type: "json" };
import { programs } from "./programs.node.ts";
import { barsHtml, chartHtml, render } from "./render.ts";
import { KEPT, opened, share, type Session } from "./session.ts";

const after = (edit: (s: Session) => void): number => {
  const s = opened(programs);
  edit(s);
  s.stretch();
  s.stretch();
  return share(s.view().stretches.at(-1)!);
};

test("the opening picture is what the machine does", () => {
  assert.deepEqual(opened(programs).view(), opening);
  assert.match(render(), /9 programs are running, and the processor works 21% of the time/);
});

test("each phrase in the text puts the machine where the sentence says", () => {
  const fifo = after((s) => (s.machine.policy = "fifo"));
  const oracle = after((s) => (s.machine.policy = "oracle"));
  const fast = after((s) => (s.fast = true));
  const twelve = after((s) => s.running(12));
  const five = after((s) => s.running(5));
  assert.ok(fifo < 5 && oracle < 21 && twelve < 21, `${fifo} ${oracle} ${twelve}`);
  assert.ok(fast > 30 && fast < 50, String(fast));
  assert.ok(five > 70, String(five));
});

test("letting in, taking out and toggling keep the frames in order", () => {
  const s = opened(programs);
  for (const n of [12, 0, 1, 12, 3]) {
    s.running(n);
    s.stretch();
    const v = s.view();
    assert.equal(v.jobs.filter((j) => j.running).length, n);
    assert.ok(v.jobs.reduce((a, j) => a + j.held, 0) <= 256);
    for (const j of v.jobs) if (!j.running) assert.equal(j.held + j.need, 0);
    assert.ok(barsHtml(v).includes("memory ends here"));
  }
  const v = s.view();
  assert.equal(v.stretches.length, KEPT);
  assert.equal(chartHtml(v).split("<li>").length - 1, KEPT);
});
