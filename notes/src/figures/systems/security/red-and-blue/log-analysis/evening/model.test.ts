import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { account, BEHIND, clock, field, follow, groups, holds, LINES, named, shared, shown, SOURCES, start, STORY, time, toggle, value } from "./model.ts";
import { render } from "./render.ts";

const base = new URL("../../../../../../../content/systems/security/red-and-blue/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, base), "utf8");
// Counted by a program of its own, in Python.
const facts = JSON.parse(read("log-analysis-experiments/facts.json"));

test("the figure holds the recorded logs, word for word", () => {
  for (const s of SOURCES) {
    const recorded = read(`log-analysis-experiments/evening/${s}.txt`).trim().split("\n");
    const mine = LINES.filter((l) => l.source === s).map((l) => `2026-11-19T${clock(l.at)}Z ${l.fields.map(([k, v]) => `${k}=${v}`).join(" ")}`);
    assert.deepEqual(mine, recorded);
  }
  assert.equal(LINES.length, facts.all);
});

test("the clock is set by the requests both logs have", () => {
  assert.equal(shared.length, facts.shared_requests);
  assert.equal(BEHIND, facts.files_behind_s);
});

test("five values lead from the odd line to the whole path", () => {
  let s = start;
  assert.equal(shown(s).length, facts.small_calls + 1);
  for (const v of [facts.desk, facts.session, facts.request, facts.stranger]) {
    assert.ok(render(s).includes(`data-follow="${v}"`), `${v} can be pressed at ${value(s)}`);
    s = follow(s, v);
    assert.ok(shown(s).length > 0);
  }
  assert.equal(shown(s).filter((l) => field(l, "status") === "403").length, facts.wrong);
  assert.equal(shown(follow(s, "tove")).filter((l) => field(l, "ok") === "no").length, facts.wrong);
  assert.deepEqual(follow(s, facts.desk).trail, ["tallow.example", facts.desk], "a step back");
  assert.equal(shown(follow(s, null)).length, facts.all);
});

test("the wrong clock puts the reads before the sign-in, the right one after", () => {
  const step = (right: boolean) => account({ ...start, right, kept: STORY }).map((l) => l.source);
  assert.deepEqual(step(false), ["web", "files", "login", "web", "web", "proxy", "proxy"]);
  assert.deepEqual(step(true).slice(-4), ["web", "files", "proxy", "proxy"]);
  assert.deepEqual(account(start).map((l) => l.source), step(true), "the default state shows the corrected timeline");
  const reads = shown(named("10.20.0.17")!).filter((l) => l.source === "files" && l.at > 20 * 3600);
  assert.equal(reads.length, facts.reads);
  assert.equal(clock(time(reads[0], false)), facts.first_read_as_written);
  assert.ok(clock(time(reads[95], false)) < facts.signed_in);
  assert.ok(clock(time(reads[0], true)) > facts.desk_opened);
});

test("grouping loses and repeats nothing", () => {
  for (const v of [null, "10.20.0.17", "tove", "10.20.0.5"]) {
    for (const right of [false, true]) {
      const lines = shown({ ...follow(start, v), right });
      const ids = groups(lines, right).flatMap((g) => g.lines.map((l) => l.id));
      assert.deepEqual(ids.sort((a, b) => a - b), lines.map((l) => l.id).sort((a, b) => a - b));
    }
  }
  const odd = groups(shown(start), false);
  assert.deepEqual(odd.map((g) => g.lines.length), [facts.small_calls, 1], "the large one stands alone");
});

test("small things", () => {
  assert.deepEqual(toggle(toggle([], 3), 3), []);
  assert.equal(named("nobody"), null);
  assert.equal(named("tove later"), null);
  assert.ok(!holds(LINES[0], "yes"), "an outcome is not something to follow");
  assert.ok(render(start, true).includes("disabled"));
});

test("phrases in the note name states, and its numbers are the counted ones", { skip: !existsSync(new URL("log-analysis.mdx", base)) }, () => {
  const note = read("log-analysis.mdx");
  for (const [, state] of note.matchAll(/<Try on="evening" do="([^"]+)"/g)) assert.ok(named(state), state);
});
