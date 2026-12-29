import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { hung, play, type Mode } from "./model.ts";

const recorded = readFileSync(new URL("../../../../../../../content/systems/networks/linux-stack/tcp-receive-and-wakeups-experiments/moves.txt", import.meta.url), "utf8").trim().split("\n");

test("the model returns what Linux 6.18 returned, in every recorded order", () => {
  assert.equal(recorded.length, 1200);
  let moves = 0;
  let hangs = 0;
  for (const line of recorded) {
    const [calls, unread] = line.split(" | ");
    const [mode, order, ...results] = calls.split(" ");
    const steps = play(mode as Mode, order);
    assert.deepEqual(steps.map((s) => s.result), results, line);
    assert.equal(steps.at(-1)!.after.queue, Number(unread), line);
    moves += steps.length;
    if (hung(steps.at(-1)!.after)) hangs++;
  }
  console.log(`${moves} moves, ${hangs} orders end in a hang`);
});

test("a level-triggered socket never ends in a hang", () => {
  for (const line of recorded) if (line.startsWith("level")) for (const s of play("level", line.split(" ")[1])) assert.ok(!hung(s.after), line);
});

test("states named in the text", () => {
  const end = (mode: Mode, moves: string) => play(mode, moves).at(-1)!;
  assert.ok(hung(end("edge", "awrw").after));
  assert.equal(end("edge", "awrwa").result, "in");
  assert.equal(end("edge", "awrwa").after.queue, 5000);
  assert.equal(end("edge", "awrmw").result, "in");
  assert.equal(end("level", "awrw").result, "in");
  assert.ok(hung(end("edge", "afwrrrw").after));
  assert.equal(end("edge", "afwdw").after.sawEnd, true);
  assert.equal(end("level", "afwdw").result, "in+hup");
  assert.ok(hung(end("oneshot", "awdwa").after));
});
