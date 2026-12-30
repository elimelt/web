// The spans' two maxima against objects.c, which plays every order of the six
// calls with counters. The recorded output is checked here; where a C compiler
// is present the listing is compiled and run again.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { LAST, STORY, WHO, at, drag, run, type Result, type Span, type State, type Who } from "./model.ts";
import { plotHtml, render, statusText } from "./render.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const lab = path.join(here, "../../../../../../../content/systems/operating-systems/kernels-and-processes/windows-objects-handles-refcounts-experiments");
const recorded = readFileSync(path.join(lab, "objects.txt"), "utf8");
const lines = recorded.trimEnd().split("\n");

const orderOf = (s: State) =>
  WHO.flatMap((w) => [[w as string, at(w, s.spans[w][0])], [w.toLowerCase(), at(w, s.spans[w][1])]] as [string, number][])
    .sort((a, b) => a[1] - b[1])
    .map(([c]) => c)
    .join("");

/** The state after time t, spelled as objects.c spells it. */
function after(s: State, r: Result, t: number): string {
  const objs = r.objects
    .filter((o) => o.from <= t)
    .map((o) => {
      const g = o.segments.find((x) => x.from <= t && t < x.to);
      return g ? `${g.handles},${g.refs},${+g.named},0` : "0,0,0,1";
    });
  const uses = r.holds.K !== null && at("K", s.spans.K[0]) <= t && t < at("K", s.spans.K[1]);
  return objs.join("/") + (!uses ? "-" : r.stale !== null && r.stale <= t ? "!" : "+");
}

test("all 360 recorded runs of objects.c", () => {
  assert.equal(new Set(lines.map((l) => l.split(" ").slice(0, 3).join(" "))).size, 360);
  for (const line of lines) {
    const [order, counted, permanent, ...steps] = line.split(" ");
    const step = (c: string) => 2 + 2 * order.indexOf(c);
    const spans = Object.fromEntries(WHO.map((w) => [w, [step(w), step(w.toLowerCase())] as Span])) as Record<Who, Span>;
    const s: State = { spans, counted: counted === "1", permanent: permanent === "1" };
    assert.equal(orderOf(s), order);
    const r = run(s);
    const times = [...order].map((c) => at(c.toUpperCase() as Who, step(c)));
    assert.deepEqual(times.map((t) => after(s, r, t)), steps, line);
  }
});

test("the printed listing still gives the recorded output", (t) => {
  if (spawnSync("cc", ["--version"]).error) return t.skip("no C compiler");
  const dir = mkdtempSync(path.join(tmpdir(), "objects-"));
  try {
    execFileSync("cc", ["-O1", "-Wall", "-Werror", "-o", path.join(dir, "objects"), path.join(lab, "objects.c")]);
    assert.equal(execFileSync(path.join(dir, "objects"), { encoding: "utf8" }), recorded);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("every state the bars can reach: the name never outlives the memory", () => {
  const some: Span[] = [];
  for (let a = 0; a < LAST; a += 3) for (let b = a + 1; b <= LAST; b += b === LAST - 1 ? 1 : 3) some.push([a, Math.min(b, LAST)]);
  for (const A of some) for (const B of some) for (const K of some) for (const counted of [true, false]) {
    const s: State = { spans: { A, B, K }, counted, permanent: false };
    const r = run(s);
    for (const o of r.objects) {
      if (o.freed) assert.ok(o.nameGone && o.nameGone.at <= o.freed.at);
      assert.equal(o.segments[0].from, o.from);
      o.segments.slice(1).forEach((g, i) => assert.equal(g.from, o.segments[i].to));
      assert.equal(o.segments[o.segments.length - 1].to, o.freed?.at ?? Infinity);
    }
    if (counted) assert.equal(r.stale, null);
    assert.doesNotMatch(plotHtml(s) + statusText(s), /NaN|undefined|Infinity|width:(-|0\.00%)/);
  }
});

test("what the text says of each state", () => {
  const story = run(STORY);
  assert.equal(story.objects.length, 2);
  assert.deepEqual([story.objects[0].nameGone!.by, story.objects[0].freed!.by], ["A", "K"]);
  // Stretching the driver's bar moves only the second end.
  const longer = run({ ...STORY, spans: { ...STORY.spans, K: [3, 18] } });
  assert.deepEqual(longer.objects[0].nameGone, story.objects[0].nameGone);
  assert.ok(longer.objects[0].freed!.at > story.objects[0].freed!.at);
  // A closing after B asks: one event.
  assert.equal(run({ ...STORY, spans: { ...STORY.spans, A: [1, 12] } }).objects.length, 1);
  assert.equal(run({ ...STORY, counted: false }).stale, story.objects[0].nameGone!.at);
  assert.equal(run({ ...STORY, spans: { ...STORY.spans, K: [3, LAST] } }).objects[0].freed, null);
  assert.equal(run({ ...STORY, permanent: true }).objects.length, 1);
});

test("drag keeps a span inside the plot and a step long", () => {
  assert.deepEqual(drag([3, 8], "from", 12), [7, 8]);
  assert.deepEqual(drag([3, 8], "to", 0), [3, 4]);
  assert.deepEqual(drag([3, 8], "to", 99), [3, LAST]);
  assert.deepEqual(drag([3, 8], "both", 99), [15, 20]);
  assert.deepEqual(drag([3, 8], "both", -5), [0, 5]);
});

test("the page has a finished picture before any script", () => {
  const html = render();
  assert.equal(html.match(/role="slider"/g)!.length, 6);
  assert.match(html, /name removed/);
  assert.match(html, /memory freed/);
  assert.match(html, /second event/);
});
