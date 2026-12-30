import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { type Packet, POLL_ENDS, receive } from "./model.ts";
import { barsHtml, OPENING } from "./render.ts";
import { bars, move, names, read, type Row, write } from "./row.ts";

const lab = "content/systems/networks/linux-stack/merging-packets-experiments/";
const lines = (name: string) => readFileSync(lab + name, "utf8").trim().split("\n");

const row = (line: string): (Packet | null)[] =>
  line.split(" ").map((text) => {
    if (text === "|") return POLL_ENDS;
    const [flow, seq, len, flags, ack, id, ttl, ts] = text.split(":").map(Number);
    return { flow, seq, len, flags, ack, id, ttl, ts };
  });

test("the model makes the buffers that Linux 6.18 made, in the same order", () => {
  const rows = lines("rows.txt"), kernel = lines("buffers.txt");
  assert.equal(rows.length, 600);
  assert.equal(kernel.length, rows.length);
  const wrong = rows.flatMap((line, i) => {
    const model = receive(row(line)).map((b) => b.packets.join()).join(" ");
    return model === kernel[i] ? [] : [`${i}: ${line}\n  model  ${model}\n  kernel ${kernel[i]}`];
  });
  assert.equal(wrong.length, 0, wrong.length + "\n" + wrong.slice(0, 3).join("\n"));
});

const shape = (row: Row) => {
  const at = row.flatMap((t, column) => (t === "end" ? [] : [column]));
  return bars(row).map((b) => b.columns.map((c) => at.indexOf(c)).join()).join(" ");
};

test("the figure draws the buffers that Linux made, on 400 of its own states", () => {
  const states = lines("figure-states.txt"), kernel = lines("figure-buffers.txt");
  assert.equal(states.length, 400);
  states.forEach((state, i) => assert.equal(shape(read(state)), kernel[i], state));
});

test("the states that the text names", () => {
  const count = (state: string) => bars(read(state)).length;
  assert.equal(count(OPENING), 4);
  assert.equal(count("1 2 3 4 5 6 7 8 |"), 1);
  assert.equal(count("1 2b 3 4b 5 6b 7 8b |"), 2);
  assert.equal(count("1 2 3 4p 5 6 7 8 |"), 2);
  assert.equal(count("1 2 3 4h 5 6 7 8 |"), 2);
  assert.equal(count("1h 2 3 4 5 6 7 8 |"), 2);
  assert.equal(count("1 2 3 | 4 5 6 7 8"), 2);
  assert.equal(count("1 3 2 4 6 5 8 7 |"), 8);
});

test("three moves are the fewest that leave eight packets in eight buffers", () => {
  const start = "1 2 3 4 5 6 7 8 |";
  let seen = new Set([start]), fringe = [start];
  const most: number[] = [];
  for (let moves = 1; moves <= 3; moves++) {
    const next: string[] = [];
    for (const state of fringe) for (let from = 0; from < 8; from++) for (let to = 0; to < 8; to++) {
      const text = write(move(read(state), from, to));
      if (!seen.has(text)) seen.add(text), next.push(text);
    }
    most.push(Math.max(...next.map((t) => bars(read(t)).length)));
    fringe = next;
  }
  assert.deepEqual(most, [4, 7, 8]);
});

test("a state reads and writes back", () => {
  for (const state of lines("figure-states.txt")) assert.equal(write(read(state)), state);
  assert.deepEqual([...names(read("1 2b 3h 4bp |")).values()], ["1", "a", "2", "b"]);
});

test("a mark inside the row draws the end of both batches", () => {
  const lines = (state: string) => barsHtml(read(state), 5).match(/gl-poll/g)!.length;
  assert.equal(lines(OPENING), 1);
  assert.equal(lines("1 2 3 4 | 5 6 7 8"), 2);
  assert.deepEqual(bars(read("1 2 3 4 | 5 6 7 8")).map((b) => [b.why, b.closed]), [["batch is over", 4], ["batch is over", 9]]);
});
