import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { EVENTS, PX } from "./OnePacketLine/render.ts";
import { ROWS, rowsHtml } from "./OnePacketPlaces/render.ts";
import { answers, packet, spans, telling } from "./model.ts";

const at = "../../../../../../content/systems/networks/linux-stack/one-packet-experiments/";
const file = (name: string) => readFileSync(new URL(at + name, import.meta.url));
const [head, ...lines] = gunzipSync(file("rows.csv.gz")).toString().trim().split("\n").map((l) => l.split(","));
const recorded = (way: string) => lines.filter((l) => l[0] === way && l[1] === "all").map((l) => Object.fromEntries(head.map((h, i) => [h, l[i]])));
const results = JSON.parse(file("results.json").toString());

test("each percentile is a recorded packet, and as many were as fast as it says", () => {
  for (const [way] of ROWS) {
    const rows = recorded(way);
    assert.equal(answers(way), rows.length);
    for (let p = 1; p < 100; p++) {
      const m = packet(way, p);
      const same = rows.some((r) => Object.entries(m).every(([k, ns]) => Number(r[k]) === ns));
      assert.ok(same, `${way} ${p} was never recorded`);
      const atLeast = rows.filter((r) => Number(r.back) <= m.back).length;
      const faster = rows.filter((r) => Number(r.back) < m.back).length;
      assert.ok(atLeast / rows.length >= p / 100 && faster / rows.length < p / 100, `${way} ${p}`);
    }
    for (const p of [10, 50, 90, 99]) assert.equal(packet(way, p).back, results[`${way}/all`].back[`p${p}`]);
  }
});

test("the marks come in the order the story tells", () => {
  for (const [way] of ROWS) {
    let called = 0;
    for (let p = 1; p < 100; p++) {
      const m = packet(way, p);
      const woken = way.startsWith("spin") ? [] : [m.ready, m.waking!, m.switch!];
      const path = [0, m.softirq!, m.gro!, m.stack!, ...woken, m.received!, m.back];
      assert.deepEqual(path, [...path].sort((a, b) => a - b), `${way} ${p}`);
      if (way.endsWith("other") && !way.startsWith("spin")) called += Number(m.waking! <= m.ipi_send! && m.ipi_send! < m.ipi_arrive! && m.ipi_arrive! < m.switch!);
      if (way.endsWith("same")) assert.equal(m.ipi_send, undefined, `${way} ${p} sent an interrupt`);
    }
    // In a few cases CPU 1 was up already and ran the reader before the IPI came.
    if (way.endsWith("other") && !way.startsWith("spin")) assert.ok(called >= 95, `${way}: ${called}`);
  }
});

test("on one CPU the spans follow one another, and work and telling fill the time", () => {
  for (const [way] of ROWS) {
    for (let p = 1; p < 100; p++) {
      const m = packet(way, p);
      const { cpu1, cpu2 } = spans(way, m);
      for (const lane of [cpu1, cpu2]) lane.forEach((s, i) => assert.ok(s.to > s.from && (i === 0 || s.from >= lane[i - 1].to), `${way} ${p}`));
      const read = (cpu1.length ? cpu1 : cpu2).at(-1)!;
      assert.equal(read.to, m.back);
      assert.equal(m.ready + telling(way, m) + (read.to - read.from), m.back);
    }
  }
});

test("the first drawing's labels don't touch", () => {
  EVENTS.forEach(([ns], i) => {
    if (i) assert.ok(((ns - EVENTS[i - 1][0]) / 1000) * PX >= 19, EVENTS[i][2]);
  });
});

test("every percentile draws six rows and nothing outside the drawing", () => {
  for (let p = 1; p < 100; p++) {
    const html = rowsHtml(p);
    assert.equal(html.match(/<li /g)!.length, 6);
    for (const [, left, width] of html.matchAll(/left:([\d.]+)%;width:([\d.]+)%/g)) assert.ok(Number(left) + Number(width) <= 100.01);
    assert.ok(!/NaN|undefined/.test(html));
  }
});
