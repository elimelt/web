import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { MACHINES } from "./machines.ts";
import { ask, freePages, parse, usable } from "./model.ts";
import { verdict } from "./render.ts";

const DATA = "content/systems/operating-systems/memory/page-frames-experiments/";
const file = (name: string) => readFileSync(DATA + name, "utf8");
const answers = (text: string, zone: string) => {
  const z = parse(text).find((z) => z.name === zone)!;
  return Array.from({ length: 11 }, (_, o) => ask(z, o));
};

test("the readings are the recorded ones", () => {
  assert.equal(MACHINES.busy, file("this-machine.txt").trimEnd());
  // The two refusals print their lists as "17502*4kB (U) 17537*8kB ...".
  for (const [name, report] of [["shape", "refused-64kB.txt"], ["count", "killed-4kB.txt"]] as const) {
    const text = file(report);
    const list = text.match(/^DMA32: (.*)=/m)![1].match(/\d+(?=\*)/g)!.map(Number);
    const min = Number(text.match(/min:(\d+)kB/)![1]) / 4;
    const [z] = parse(MACHINES[name]);
    assert.deepEqual([z.counts, z.min, z.reserve], [list, min, 0]);
  }
});

test("both refusals come out as the kernel gave them", () => {
  const shape = answers(MACHINES.shape, "DMA32");
  assert.deepEqual(shape, ["yes", "yes", "yes", "yes", ...Array(7).fill("none")]);
  assert.deepEqual(answers(MACHINES.count, "DMA32"), Array(11).fill("few"));
});

test("this machine: what the text says", () => {
  const [dma, dma32, normal] = parse(MACHINES.busy);
  assert.equal(freePages(dma), 3840);
  assert.equal(dma32.reserve, 13053);
  assert.ok(answers(MACHINES.busy, "DMA").every((a) => a === "few"));
  assert.ok(answers(MACHINES.busy, "DMA32").every((a) => a === "yes"));
  assert.deepEqual(answers(MACHINES.busy, "Normal"), [...Array(9).fill("yes"), "none", "none"]);
  assert.equal(Math.round(freePages(normal) / 256), 690);
  assert.equal(usable(normal, 0), 1);
  assert.equal(verdict(parse(MACHINES.busy)), "Served: 4 KB to 1 MB from Normal, 2 MB to 4 MB from DMA32.");
});

test("odd input", () => {
  assert.deepEqual(parse(""), []);
  assert.deepEqual(parse("hello\nNode zone"), []);
  assert.match(verdict([]), /Paste/);
  assert.equal(parse("Node 0, zone Normal 0 0 0 0 0 0 0 0 0 0 0")[0].counts.length, 11);
  assert.equal(usable(parse("Node 0, zone Normal 0 0 0")[0], 3), 0);
  // Two nodes keep their names apart, and nothing from the text reaches the page unescaped.
  assert.deepEqual(parse("Node 0, zone Normal 1 2\nNode 1, zone Normal 3 4").map((z) => z.name), ["Normal, node 0", "Normal, node 1"]);
  assert.ok(!verdict(parse("Node 0, zone <img/onerror=1> 9 9")).includes("<img"));
  parse("Node 0, zone x 1 2\n".repeat(100000));
});
