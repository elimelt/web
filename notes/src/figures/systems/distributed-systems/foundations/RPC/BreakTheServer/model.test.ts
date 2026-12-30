import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FAILS } from "./render.ts";
import { type Fault, SERVERS, broken, carry, judge, play } from "./model.ts";

// Written by break_servers.py: the real server files, run in processes that
// are really killed, against a SQLite file.
const recorded = JSON.parse(
  readFileSync(new URL("../../../../../../../content/systems/distributed-systems/foundations/rpc-experiments/break-servers.json", import.meta.url), "utf8"),
) as Record<string, [string[], number | null, number, number[][]][]>;

/** The recording names a crash by position; the model by the step it precedes. */
function toModel(server: number, faults: string[]): Fault[] {
  const out: Fault[] = [];
  for (const f of faults) {
    if (f.startsWith("crash@")) {
      const steps = play(server, [...out, "ok"]).attempts[out.length].steps;
      out.push(`crash:${steps[Number(f.slice(6))].kind}`);
    } else out.push(f as Fault);
  }
  return out;
}

for (const [i, { name }] of SERVERS.entries()) {
  test(`${name}: every schedule ends as it did when the file ran`, () => {
    const runs = recorded[String(i + 1)];
    for (const [faults, reply, balance, traces] of runs) {
      const r = play(i, toModel(i, faults));
      const label = faults.join(" ");
      assert.equal(r.reply, reply, label);
      assert.equal(r.balance, balance, label);
      assert.deepEqual(r.attempts.map((a) => (a.fault === "request" ? [] : a.steps.map((s) => s.line))), traces, label);
    }
  });
}

test("which servers can be broken, and the count the text gives", () => {
  const breaks = Object.keys(recorded).map((k, i) => recorded[k].filter(([f]) => broken(judge(play(i, toModel(i, f))))).length);
  assert.deepEqual(breaks.map((n) => n > 0), [true, true, true, true, false]);
  assert.deepEqual(FAILS, [true, true, true, true, false]);
  assert.equal(recorded["5"].length, 501);
});

test("losing requests alone never makes any server pay twice", () => {
  for (let i = 0; i < 5; i++) for (const f of [["request"], ["request", "request"], ["request", "request", "request"]] as Fault[][]) assert.ok(play(i, f).balance >= 70);
});

test("states the text names", () => {
  const says = (server: number, ...faults: Fault[]) => judge(play(server - 1, faults));
  assert.equal(says(1, "request"), "once");
  assert.equal(says(1, "reply"), "twice");
  assert.equal(says(2, "reply"), "once");
  assert.equal(says(2, "crash:return"), "twice");
  assert.equal(says(3, "crash:return"), "once");
  assert.equal(says(3, "crash:note"), "twice");
  assert.equal(says(4, "crash:pay"), "false");
  assert.equal(says(5, "crash:commit"), "once");
  assert.equal(says(5, "reply", "reply", "reply"), "unsure-paid");
  assert.equal(says(5, "request", "request", "request"), "unsure-not");
});

test("a fault carried to another server is one that server can have", () => {
  for (let to = 0; to < 5; to++)
    for (const kind of ["begin", "check", "pay", "note", "commit", "return"] as const) {
      const [f] = carry([`crash:${kind}`], to);
      assert.equal(play(to, [f]).attempts[0].fault, f);
    }
});
