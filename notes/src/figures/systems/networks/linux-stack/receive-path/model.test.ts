import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { EVENTS, NOTES, PX } from "./OnePacketLine/render.ts";
import { ROWS, WIDE, rowsHtml } from "./OnePacketPlaces/render.ts";
import { ANSWERS, around, spans, telling, typical } from "./model.ts";
import type { Mark } from "./model.ts";

const at = "../../../../../../content/systems/networks/linux-stack/one-packet-experiments/";
const file = (name: string) => readFileSync(new URL(at + name, import.meta.url));
const [head, ...lines] = gunzipSync(file("rows.csv.gz")).toString().trim().split("\n").map((l) => l.split(","));
const recorded = (way: string) => lines.filter((l) => l[0] === "29" && l[1] === way && l[2] === "all").map((l) => Object.fromEntries(head.map((h, i) => [h, l[i]])));
const RANKS = Array.from({ length: 19 }, (_, i) => 5 * (i + 1));

test("each time line is the average of the 40 recorded packets around its rank", () => {
  for (const [way] of ROWS) {
    const rows = recorded(way).sort((a, b) => Number(a.back) - Number(b.back));
    assert.equal(rows.length, ANSWERS);
    for (const p of RANKS) {
      const near = rows.slice(8 * p - 20, 8 * p + 20);
      const kept = near.filter((r) => way.startsWith("spin") || way.endsWith("same") || (r.ipi_send && r.ipi_arrive && Number(r.ipi_arrive) < Number(r.switch)));
      // CPU 1 was seldom up by itself before the interrupt came.
      assert.ok(kept.length >= 34, `${way} ${p}: ${kept.length}`);
      for (const [mark, ns] of Object.entries(around(way, p))) {
        const mean = kept.reduce((sum, r) => sum + Number(r[mark]), 0) / kept.length;
        assert.ok(Math.abs(mean - ns) <= 1, `${way} ${p} ${mark}: ${mean} ${ns}`);
      }
    }
  }
});

test("the first drawing is one recorded packet", () => {
  assert.ok(recorded("sleep-other").some((r) => Object.entries(typical).every(([k, ns]) => Number(r[k]) === ns)));
});

test("on one CPU the spans follow one another, and every stretch until recv returns has a name", () => {
  const check = (way: (typeof ROWS)[number][0], m: ReturnType<typeof around>) => {
    const { cpu1, cpu2 } = spans(way, m);
    for (const lane of [cpu1, cpu2]) lane.forEach((s, i) => assert.ok(s.to > s.from && (i === 0 || s.from === lane[i - 1].to), way));
    // Together the two lanes leave no hole.
    const all = [...cpu1, ...cpu2].sort((a, b) => a.from - b.from);
    let reached = 0;
    for (const s of all) {
      assert.ok(s.from <= reached, `${way}: nothing drawn from ${reached} to ${s.from}`);
      reached = Math.max(reached, s.to);
    }
    const read = (cpu1.length ? cpu1 : cpu2).at(-1)!;
    assert.equal(read.to, m.back);
    if (way !== "spin-same") assert.equal(m.ready + telling(way, m) + (read.to - read.from), m.back);
  };
  for (const [way] of ROWS) for (const p of RANKS) check(way, around(way, p));
  check("sleep-other", typical);
});

test("the first drawing's labels don't touch, and its notes keep to their stretch", () => {
  const y = (ns: number) => (ns / 1000) * PX;
  EVENTS.forEach(([ns], i) => {
    if (i) assert.ok(y(ns - EVENTS[i - 1][0]) >= 19, EVENTS[i][2]);
  });
  for (const [ns] of NOTES) {
    const next = EVENTS.find(([t]) => t > ns)![0];
    assert.ok(y(next - ns) - 34 >= 130, "no room for six lines on a phone");
  }
});

test("every rank draws six rows and nothing outside the drawing", () => {
  for (const p of RANKS) {
    const html = rowsHtml(p);
    assert.equal(html.match(/<li /g)!.length, 6);
    for (const [, left, width] of html.matchAll(/left:([\d.]+)%;width:([\d.]+)%/g)) assert.ok(Number(left) + Number(width) <= 100.01);
    assert.ok(!/NaN|undefined/.test(html));
  }
});

test("a wait that runs off the drawing is drawn up to its edge", () => {
  const m = around("sleep-other", 95);
  assert.ok(m.back / 1000 > WIDE);
  const first = rowsHtml(95).split("</li>")[0];
  const ends = [...first.matchAll(/left:([\d.]+)%;width:([\d.]+)%/g)].map(([, l, w]) => Number(l) + Number(w));
  assert.ok(Math.max(...ends) > 99.9);
});

// The sentences of the note that name an order, not a size.
test("the orders hold in the pooled answers of both days, stamped or not", () => {
  const med = (day: string, way: string, stamped: string) => {
    const xs = lines.filter((l) => l[0] === day && l[1] === way && l[2] === stamped).map((l) => Number(l[head.indexOf("back")])).sort((a, b) => a - b);
    return xs.length ? xs[xs.length >> 1] : NaN;
  };
  for (const [day, stamped] of [["29", "all"], ["29", "irq"], ["30", "all"], ["30", "irq"]]) {
    const m = (way: string) => med(day, way, stamped);
    assert.ok(m("sleep-other") > 2.5 * m("sleep-same") && m("sleep-other") > 2.5 * m("spin-other"), `${day} ${stamped}`);
    if (stamped === "irq" && day === "29") continue; // three ways had no control that day
    const near = ["spin-other", "sleep-same", "awake-same", "spin-same"].map(m);
    assert.ok(m("sleep-other") > 1.2 * m("awake-other") && m("awake-other") > 1.4 * Math.max(...near), `${day} ${stamped}`);
  }
});

test("the marks a figure needs are there", () => {
  const need: Mark[] = ["softirq", "gro", "stack", "runnable", "poll_end"];
  for (const k of need) assert.equal(typeof typical[k], "number");
});
