import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PANELS, typical } from "../neighbour/render.ts";
import { END, NAMES, TOTAL, at, parse, percent, runs, size, type Kind } from "./model.ts";
import { sayHtml } from "./render.ts";

const table = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/operating-systems/memory/page-cache-experiments/results.json", import.meta.url), "utf8")) as {
  run: string; program_done_s: number; all_on_disk_s: number; most_unwritten_mb: number;
  append_fsync: { during: { median: number; worst: number } };
}[];
const of = (kind: string) => table.filter((r) => r.run.startsWith(`${kind}-`));

test("no line ever falls, and the disk never has more than was written", () => {
  for (const [kind, r] of Object.entries(runs)) {
    assert.equal(r.said.length, r.disk.length, kind);
    assert.equal(r.said[r.said.length - 1], TOTAL, kind);
    assert.equal(r.disk[r.disk.length - 1], TOTAL, kind);
    for (let i = 1; i < r.said.length; i++) assert.ok(r.said[i] >= r.said[i - 1] && r.disk[i] >= r.disk[i - 1], `${kind} at ${i}`);
    for (let t = 0; t <= END; t += 0.05) assert.ok(at(r, t).gap >= 0, `${kind} at ${t}`);
    assert.ok(r.safe < END, kind);
  }
});

test("each drawn run is one of the recorded ones", () => {
  for (const kind of Object.keys(runs)) {
    const r = runs[kind as Kind];
    assert.ok(of(kind).some((x) => Math.abs(x.all_on_disk_s - r.safe) < 0.06 && Math.abs(x.program_done_s - r.done) < 0.06), kind);
  }
});

test("whatever the limit, the disk is done at the same time", () => {
  const ends = [...of("plain"), ...of("limit"), ...of("steady"), ...of("steady8")].map((r) => r.all_on_disk_s);
  assert.ok(Math.max(...ends) - Math.min(...ends) < 2.5, ends.join(" "));
});

test("the neighbour's labels are the medians in the table", () => {
  for (const [kind] of PANELS) assert.ok(of(kind).some((x) => Math.abs(x.append_fsync.during.median - typical(kind).during) < 0.2), kind);
});

test("states and words", () => {
  assert.deepEqual(parse("limit 3"), { kind: "limit", t: 3 });
  assert.deepEqual(parse("nonsense x"), { kind: "plain", t: 1 });
  assert.equal(parse("steady 999").t, END);
  assert.equal(percent(TOTAL - 1), 99);
  assert.deepEqual([12, 994, 2014].map(size), ["12 MB", "994 MB", "2.0 GB"]);
  for (const k of Object.keys(NAMES) as Kind[]) for (const t of [0, 0.1, 5, 13.2, END]) assert.match(sayHtml(k, t), /^After/);
  assert.match(sayHtml("plain", END), /everything is on the disk/);
});
