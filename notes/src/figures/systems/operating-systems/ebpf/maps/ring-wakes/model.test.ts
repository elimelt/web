import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { type Flag, run, scene } from "./model.ts";
import { render, sumHtml } from "./render.ts";

const file = new URL("../../../../../../../content/systems/operating-systems/ebpf/maps-experiments/wakes-record.jsonl", import.meta.url);
const recorded = readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l) as { events: string; read: number[] });

test("the consumer gets as far as it got on Linux, after every event of 150 sequences", () => {
  assert.equal(recorded.length, 150);
  for (const r of recorded) {
    const sent = r.events.match(/../g)!.map((e) => ({ discard: e[0] === "d", flag: e[1] as Flag }));
    assert.deepEqual(run(sent).passed, r.read, r.events);
  }
});

test("what the text says of the figure", () => {
  const all = run(scene("000000000000"));
  assert.deepEqual([all.wakes, all.delivered, all.waiting], [12, 10, 0]);
  const stuck = run(scene("000n00000000"));
  assert.deepEqual([stuck.wakes, stuck.delivered, stuck.waiting], [3, 3, 7]);
  const mute = run(scene("nnnnnnnnnnn0"));
  assert.deepEqual([mute.wakes, mute.delivered], [0, 0]);
  const last = run(scene("nnnnnnnnnnnf"));
  assert.deepEqual([last.wakes, last.delivered, last.waiting], [1, 10, 0]);
  const fourth = run(scene("nnnfnnnfnnnf"));
  assert.deepEqual([fourth.wakes, fourth.delivered], [3, 10]);
});

test("no choice of flags delivers all with fewer than one wake, and only a forced last one does it with one", () => {
  const one: string[] = [];
  for (let n = 0; n < 3 ** 12; n++) {
    const flags = n.toString(3).padStart(12, "0").replace(/1/g, "n").replace(/2/g, "f");
    const o = run(scene(flags));
    assert.equal(o.delivered + o.waiting, 10);
    if (!o.waiting && o.wakes === 1) one.push(flags);
    if (!o.wakes) assert.equal(o.delivered, 0);
  }
  assert.ok(one.length > 0 && one.every((f) => f.slice(0, 11).search(/f/) < 0 && f[0] === "n" && f[11] === "f"), `${one.length}`);
});

test("draws any flags", () => {
  assert.equal(render().match(/data-i=/g)!.length, 12);
  assert.match(sumHtml(run(scene("000n00000000"))), /never/);
});
