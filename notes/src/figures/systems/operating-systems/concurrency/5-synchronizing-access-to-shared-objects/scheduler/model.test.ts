import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CODE, search } from "./lines.ts";
import { ending, every, play, program, type Thread, type Version } from "./model.ts";
import { moveText, render, sayHtml } from "./render.ts";

const at = (s: string) => s.split(",") as Thread[];

test("the code in the game is the code that ran", () => {
  const file = readFileSync(new URL("../../../../../../../content/systems/operating-systems/concurrency/5-synchronizing-access-to-shared-objects-experiments/queue.c", import.meta.url), "utf8");
  const p = program("if");
  assert.ok(file.includes(p.put.map((l) => l.text).join("\n")));
  assert.ok(file.includes(p.take.map((l) => l.text).join("\n")));
});

test("the number of orders, and how many end badly", () => {
  const n = (v: Version) => [every(v).orders, every(v).bad];
  assert.deepEqual(n("if"), [28, 4]);
  assert.deepEqual(n("while"), [28, 0]);
  assert.deepEqual(n("split"), [116, 40]);
  assert.deepEqual(n("bell"), [30, 2]);
  assert.deepEqual(n("broadcast"), [40, 0]);
});

test("a search by single lines agrees on which versions can go wrong", () => {
  for (const v of ["if", "while", "split", "bell", "broadcast"] as const) assert.equal(search(CODE[v]).ok, every(v).bad === 0, v);
});

test("the versions called right stay right with more threads, more room and more work", () => {
  for (const v of ["while", "broadcast", "signalAfterUnlock"]) {
    for (const o of [{ puts: [2, 2], takes: [2, 2] }, { puts: [3], takes: [1, 1, 1], room: 2 }, { puts: [2, 1], takes: [1, 1, 1] }]) assert.ok(search(CODE[v], o).ok, `${v} ${JSON.stringify(o)}`);
  }
  assert.ok(search(CODE.while, { spurious: true }).ok);
});

test("one consumer never shows the `if`, except when woken for no reason", () => {
  assert.ok(search(CODE.if, { puts: [3], takes: [3] }).ok);
  assert.ok(!search(CODE.if, { puts: [3], takes: [3], spurious: true }).ok);
});

test("the orders in the text", () => {
  const story = (v: Version, who: string) => {
    const moves = play(v, at(who));
    return [...moves.map((m) => moveText(v, m)), ending(moves.at(-1)!.after, moves.at(-1))];
  };
  assert.deepEqual(story("if", "C1,P,C2,C1"), ["C1 finds it empty, sleeps", "P puts 1, wakes C1", "C2 takes 1", "C1 takes 1 again", "wrong"]);
  assert.deepEqual(story("split", "P,C1,C2,P,C2"), ["P puts 1, no thread to wake", "C1 takes 1", "C2 finds it empty, unlocks", "P puts 2, no thread to wake", "C2 sleeps", "stuck"]);
  assert.deepEqual(story("bell", "C1,C2,P,P,C1,C2"), ["C1 finds it empty, sleeps", "C2 finds it empty, sleeps", "P puts 1, wakes C1", "P finds it full, sleeps", "C1 takes 1, wakes C2", "C2 finds it empty, sleeps", "stuck"]);
  assert.match(sayHtml("bell", play("bell", at("C1,C2,P,P,C1,C2"))), /P and C2 are never woken.*the queue has room/);
  assert.match(sayHtml("split", play("split", at("P,C1,C2,P,C2"))), /C2 is never woken.*item 2 is still in the queue/);
});

test("no shorter way to break any of them", () => {
  assert.equal(every("if").shortest!.length, 4);
  assert.equal(every("split").shortest!.length, 5);
  assert.equal(every("bell").shortest!.length, 6);
});

test("every state of every version can be drawn", () => {
  for (const v of ["if", "while", "split", "bell", "broadcast"] as Version[]) {
    const go = (path: Thread[]) => {
      const html = render(v, path);
      assert.ok(!html.includes("undefined") && !html.includes("null"), html);
      const s = play(v, path).at(-1);
      if (path.length < 4 && ending(s?.after ?? play(v, ["P"])[0].after, s) === null) for (const w of ["P", "C1", "C2"] as Thread[]) if ((s?.after.t[w].state ?? "ready") === "ready") go([...path, w]);
    };
    go([]);
  }
});
