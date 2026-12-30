// The list against tcpdump's text, the losses the wire was told to make, and
// what the client's kernel held at the same moments.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FACTS, LOST, ROWS } from "./model.ts";
import { explain, render, ties } from "./render.ts";

const lab = new URL("../../../../../../../content/systems/networks/4-transport/tcp-lab/", import.meta.url);
const read = (f: string) => readFileSync(new URL(f, lab), "utf8");
const dump = (f: string) => read(f).split("\n").filter(Boolean);
const lines = dump("connection.txt");
const info = JSON.parse(read("connection-info.json"));
const time = (l: string) => Number(l.split(" ")[0]);
const fromClient = (l: string) => l.includes("IP 10.0.0.1.");

test("every line of the capture is a row, with the same numbers", () => {
  assert.equal(ROWS.length, lines.length);
  const isn = [lines[0], lines[1]].map((l) => Number(/seq (\d+)/.exec(l)![1]));
  lines.forEach((l, i) => {
    const r = ROWS[i];
    assert.equal(r.sent, fromClient(l));
    assert.ok(Math.abs(r.ms - (time(l) - time(lines[0])) * 1000) < 0.06);
    const [mine, theirs] = r.sent ? isn : [isn[1], isn[0]];
    const len = Number(/length (\d+)/.exec(l)![1]);
    if (len) assert.deepEqual([r.seq! + mine, r.end! + mine], /seq (\d+):(\d+)/.exec(l)!.slice(1).map(Number));
    const ack = /, ack (\d+)/.exec(l);
    assert.equal(r.ack, ack ? Number(ack[1]) - theirs : undefined);
    const sack = /\{(\d+):(\d+)\}/.exec(l);
    assert.deepEqual(r.sack, sack ? [[Number(sack[1]) - theirs, Number(sack[2]) - theirs]] : undefined);
  });
});

test("the lines called lost are the segments the wire dropped", () => {
  assert.deepEqual(LOST.map((i) => ROWS[i].seq), info.args.drop.split(",").map(Number));
  assert.deepEqual(LOST, [9, 30]);
  FACTS.forEach((f, i) => f.kind === "data" && assert.equal(f.report === undefined, LOST.includes(i)));
});

test("segments on the way match the kernel's unacked minus sacked", () => {
  let checked = 0;
  for (const s of info.tcp_info) {
    // Skip samples taken within 0.1 ms after a line, when the kernel is still at work on it.
    const last = lines.findLastIndex((l) => time(l) <= s.t);
    if (last < 0 || s.t - time(lines[last]) < 0.0001) continue;
    assert.equal(FACTS[last].out, s.unacked - s.sacked, `after line ${last + 1}`);
    checked++;
  }
  assert.ok(checked > 10, `${checked} samples`);
});

test("what the text says about the list", () => {
  // Between line 8 and the silence, data leaves within 0.04 ms of an ACK.
  for (let i = 8; i <= 30; i++) {
    if (!ROWS[i].sent) continue;
    const ack = lines.slice(0, i).findLast((l) => !fromClient(l))!;
    assert.ok(time(lines[i]) - time(ack) < 40e-6);
  }
  assert.equal(Math.round(ROWS[37].ms - ROWS[36].ms), 246);
  assert.equal(FACTS[6].out, 4);
  assert.equal(FACTS[18].out, 8);
  assert.equal(FACTS[26].repeat, 3);
  assert.deepEqual(FACTS[26].frees, [27]);
  const at = (ms: number) => info.tcp_info.findLast((s: { t: number }) => (s.t - time(lines[0])) * 1000 <= ms);
  assert.equal(at(125.9).snd_cwnd, 9);
  assert.equal(at(300).snd_cwnd, 4);
  assert.equal(at(300).rto, 244000);
});

test("after the loss the window shrinks step by step, and the words for each line say so", () => {
  const at = (line: number) => info.tcp_info.findLast((s: { t: number }) => s.t <= time(lines[line]));
  // The threshold drops at once. The window follows while segments arrive.
  assert.equal(at(28).snd_ssthresh, 4);
  assert.ok(at(29).snd_cwnd > 4 && at(36).snd_cwnd === 4);
  // Four sent for nine that arrive: lines 28 and 31, and nothing on 29.
  assert.deepEqual(FACTS[28].frees, []);
  assert.deepEqual(FACTS[29].frees, [30]);
  assert.match(explain(28), /shrinking to 4, so nothing/);
  assert.match(explain(29), /every second one: line 31/);
  assert.match(explain(31), /nothing new left/);
  assert.match(explain(22), /room for one more/);
});

test("line 38 is a probe: the kernel had not cut its window or called anything lost", () => {
  const last = info.tcp_info.at(-1);
  assert.ok(last.t > time(lines[37]));
  assert.deepEqual([last.ca_state, last.snd_cwnd], [0, 4]);
});

test("a room of one waits only within a millisecond of the last segment", () => {
  for (const f of ["connection.txt", ...[2, 3, 4, 5].map((n) => `connection-run${n}.txt`)]) {
    const ls = dump(f);
    const wait = (time(ls[22]) - time(ls[21])) * 1000;
    assert.equal(fromClient(ls[23]), wait > 0.975, `${f}: ${wait}`);
  }
});

test("the other four recordings have the same segments", () => {
  const key = (l: string, base: number[]) => {
    const [mine, theirs] = fromClient(l) ? base : [base[1], base[0]];
    return `${fromClient(l)} ${/length \d+/.exec(l)![0]} ${Number(/seq (\d+)/.exec(l)?.[1] ?? mine) - mine} ${Number(/, ack (\d+)/.exec(l)?.[1] ?? theirs) - theirs} ${[...(/\{.*\}/.exec(l)?.[0] ?? "").matchAll(/\d+/g)].map((m) => Number(m[0]) - theirs)}`;
  };
  const all = (f: string) => {
    const ls = dump(f);
    const base = [ls[0], ls[1]].map((l) => Number(/seq (\d+)/.exec(l)![1]));
    return ls.map((l) => key(l, base)).sort();
  };
  for (const n of [2, 3, 4, 5]) assert.deepEqual(all(`connection-run${n}.txt`), all("connection.txt"));
});

test("every line has its words, and the markup holds them all", () => {
  ROWS.forEach((_, i) => {
    assert.ok(explain(i).length > 20);
    assert.doesNotMatch(explain(i), /undefined|NaN/);
    for (const k of ties(i).keys()) assert.ok(k !== i && ROWS[k]);
  });
  assert.equal(render().match(/role="option"/g)!.length, 44);
  assert.equal(render().match(/ts-lost/g)!.length, 2);
  assert.match(render(), /Lines 10 and 31 were lost/);
});
