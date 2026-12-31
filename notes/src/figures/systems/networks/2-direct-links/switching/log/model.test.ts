// The figure against logs that real Linux bridges replayed (events.json, made by
// events.py: random frames, moves, cable changes and emptied tables), and the
// states the text of the note describes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { HOSTS, SPARE, SWITCHES, swOf, portOf, type End, type Host, type Sw } from "../drawing.ts";
import { act, cable, flying, handle, hop, play, powerOn, send, tell, type Lan, type To } from "./model.ts";
import { controls, drawing, logHtml, render, type Row } from "./render.ts";

const dir = new URL("../../../../../../../content/systems/networks/2-direct-links/switching-experiments/", import.meta.url);
const kernel = JSON.parse(readFileSync(new URL("events.json", dir), "utf8")) as { logs: { event: [string, ...unknown[]]; got: Record<Host, number>; tables: Record<string, Record<Host, number>> }[][] };

const tables = (lan: Lan) => Object.fromEntries(SWITCHES.map((s) => [`s${s}`, Object.fromEntries([...lan.table[s]].sort())]));

test("tables and deliveries are those of Linux bridges, event by event", () => {
  let events = 0;
  for (const log of kernel.logs) {
    const lan = powerOn();
    for (const step of log) {
      const [kind, x, y, signed] = step.event;
      let got: Record<Host, number> = { A: 0, B: 0, C: 0 };
      if (kind === "send") {
        send(lan, x as Host, y as To, (signed as Host | null) ?? undefined);
        got = lan.log.at(-1)!.got;
      } else if (kind === "move") {
        const end = `${String(x)[1]}.${y}` as End;
        const old = lan.at.C;
        const t = lan.table[swOf(old)];
        for (const [h, p] of [...t]) if (p === portOf(old)) t.delete(h);
        lan.at.C = end;
      } else if (kind === "spare") cable(lan, x as boolean);
      else for (const s of SWITCHES) lan.table[s].clear();
      assert.deepEqual({ ...got }, step.got, JSON.stringify(log));
      assert.deepEqual(tables(lan), step.tables, JSON.stringify(log));
      assert.equal(lan.copies.length, 0);
      events++;
    }
  }
  assert.ok(events >= 900);
});

const last = (script: string) => {
  const lan = play(script);
  return { lan, e: lan.log.at(-1)!, ...tell(lan.log.at(-1)!) };
};

test("what the text says about the first frames", () => {
  const first = last("A>C");
  assert.deepEqual(first.e.got, { A: 0, B: 1, C: 1 });
  assert.deepEqual(first.e.flooded, [1, 2, 3]);
  const reply = last("A>C C>A");
  assert.deepEqual(reply.e.got, { A: 1, B: 0, C: 0 });
  assert.deepEqual(reply.e.flooded, []);
});

test("what the text says about the move", () => {
  const start = "A>C C>A B>C C@1";
  assert.deepEqual(last(`${start} A>C`).e.got, { A: 0, B: 0, C: 0 });
  assert.deepEqual(last(`${start} B>C`).e.got, { A: 0, B: 0, C: 0 });
  assert.deepEqual(last(`${start} C>A`).e.got, { A: 1, B: 0, C: 0 });
  assert.deepEqual(last(`${start} C>A A>C`).e.got, { A: 0, B: 0, C: 1 });
  assert.deepEqual(last(`${start} C>A B>C`).e.got, { A: 0, B: 0, C: 0 });
  assert.deepEqual(last(`${start} C>* B>C`).e.got, { A: 0, B: 0, C: 1 });
  assert.equal(last(`${start} wait B>C`).e.got.C, 1);
  assert.deepEqual(last(`${start} C>A B>C C>* B>C`).e.got, { A: 0, B: 0, C: 1 });
});

test("with the spare cable in, one broadcast circles until it comes out", () => {
  const { lan, e } = last("A>C C>A in A>*");
  assert.equal(e.endless, true);
  const seenAt = { 1: new Set<number>(), 2: new Set<number>() };
  for (let i = 0; i < 300; i++) {
    hop(lan);
    assert.ok(lan.copies.length === 2);
    seenAt[1].add(lan.table[1].get("A")!);
    seenAt[2].add(lan.table[2].get("A")!);
  }
  assert.ok(!seenAt[1].has(1), "S1 no longer has the port A is plugged into");
  assert.deepEqual([...seenAt[2]].sort(), [3, 4], "S2 keeps changing A's port");
  for (const h of HOSTS) assert.ok(Math.abs(e.got[h] - 202) <= 2, `${h} ${e.got[h]}`);
  // A frame for A sent now is not reliable; pulling the cable ends it all.
  cable(lan, false);
  assert.equal(lan.copies.length, 0);
  assert.match(tell(lan.log.at(-1)!).said, /copies stop/);
  // Known addresses don't circle, even in a loop.
  assert.equal(last("A>C C>A B>* in A>C").e.endless, false);
});

test("a frame to a silent host circles until that host speaks", () => {
  for (let wait = 0; wait < 9; wait++) {
    const { lan, e } = last("in A>C");
    assert.equal(e.endless, true);
    assert.match(tell(e).said, /until C sends a frame/);
    for (let i = 0; i < wait; i++) hop(lan);
    assert.equal(e.over, undefined);
    act(lan, "C>A");
    for (let i = 0; i < 9; i++) hop(lan);
    // C's own frame may now go round after A, whose entries the loop has bent into a circle.
    assert.ok(!flying(lan, e));
    assert.equal(e.over, "heard");
    assert.match(tell(e).said, /^It circled until a switch received a frame from C/);
  }
});

test("pulling the cable ends the storm but leaves A unreachable until it speaks, as on Linux", () => {
  const storm = JSON.parse(readFileSync(new URL("storm.json", dir), "utf8")).broadcast as { after_the_pull: Record<string, number> }[];
  assert.equal(storm.length, 5);
  for (const r of storm) assert.deepEqual(r.after_the_pull, { s1_has_A_on_port: 3, A_gets_from_B: 0, A_gets_from_B_once_A_spoke: 1 });
  for (let wait = 0; wait < 12; wait++) {
    const lan = play("A>C C>A B>* in A>*");
    for (let i = 0; i < wait; i++) hop(lan);
    act(lan, "out");
    assert.equal(lan.table[1].get("A"), 3);
    assert.match(tell(lan.log.at(-2)!).said, /circled until the cable was pulled out/);
    for (const [word, got] of [["B>A", 0], ["C>A", 0], ["A>*", 0], ["B>A", 1]] as const) {
      act(lan, word);
      assert.equal(lan.log.at(-1)!.got.A, got, `${word} after ${wait}`);
    }
  }
});

test("a signed frame takes C's frames away until C is heard again at each switch", () => {
  assert.equal(last("A>C C>A B>C AasC>B").e.got.B, 1);
  assert.match(last("A>C C>A B>C AasC>B").said, /S1 and S2 accept the address/);
  assert.deepEqual(last("A>C C>A B>C AasC>B B>C").e.got, { A: 1, B: 0, C: 0 });
  // C to B corrects S2 and not S1.
  const { lan } = last("A>C C>A B>C AasC>B C>B");
  assert.deepEqual([lan.table[1].get("C"), lan.table[2].get("C")], [1, 4]);
});

test("a switch that floods into nothing isn't said to flood", () => {
  assert.match(last("A>C C>A B>C C@1 A>C").said, /S3 doesn’t, and nothing else is plugged in there\. Nobody gets it/);
  assert.match(last("A>C C>A B>* in A>* out B>A").said, /on the port the frame came in on/);
});

test("a switch never sends a frame back out of the port it came in on", () => {
  assert.deepEqual(handle(new Map([["C", 3]]), "A", "C", 3), { out: [], knew: true });
  assert.deepEqual(handle(new Map(), "A", "C", 3).out, [1, 2, 4]);
});

test("every reachable state draws and reads cleanly", () => {
  const words = ["A>B", "A>C", "A>*", "B>A", "B>*", "C>A", "C>B", "C>*", "AasC>B", "AasC>*", "C@1", "C@2", "C@3", "in", "out", "wait"];
  let seed = 5;
  const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let k = 0; k < 400; k++) {
    const script = Array.from({ length: 1 + rand(12) }, () => words[rand(words.length)]).join(" ");
    const lan = play(script);
    for (let i = 0; i < rand(9); i++) if (lan.copies.length) hop(lan);
    const html = drawing(lan) + logHtml(lan);
    assert.doesNotMatch(html, /undefined|NaN|null/, script);
    const hosts = HOSTS.map((h) => lan.at[h]);
    assert.equal(new Set(hosts).size, 3, script);
    assert.ok(!hosts.some((e) => SPARE.includes(e)));
  }
  assert.match(render({ start: "A>C", rows: ["wait"] }), /got it/);
  for (const [rows, n] of [[["wait"], 11], [["move", "sign", "wait"], 16], [["spare"], 12]] as [Row[], number][]) assert.equal(controls(rows).match(/<button/g)!.length, n);
});

export type { Sw };
