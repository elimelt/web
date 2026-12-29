// The figure against logs that real Linux bridges replayed (events.json, made by
// events.py: random frames, moves, cable changes and emptied tables), and the
// states the text of the note describes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { HOSTS, SPARE, SWITCHES, swOf, portOf, type End, type Host, type Sw } from "../drawing.ts";
import { cable, handle, hop, play, powerOn, send, tell, type Lan, type To } from "./model.ts";
import { controls, drawing, logHtml, render } from "./render.ts";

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
        if (signed) {
          // The page has no forged frames; its switches still have to treat them as Linux does.
          lan.log.push({ kind: "send", src: signed as Host, to: y as To, knew: [], flooded: [], corrected: [], forgot: [], got, endless: false, stopped: false });
          lan.copies = [{ src: signed as Host, to: y as To, at: lan.at[x as Host], entry: lan.log.length - 1 }];
          while (lan.copies.length) hop(lan);
        } else send(lan, x as Host, y as To);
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
  assert.deepEqual([...seenAt[2]].sort(), [3, 4], "S2 keeps changing its mind");
  for (const h of HOSTS) assert.ok(Math.abs(e.got[h] - 202) <= 2, `${h} ${e.got[h]}`);
  // A frame for A sent now is not reliable; pulling the cable ends it all.
  cable(lan, false);
  assert.equal(lan.copies.length, 0);
  assert.match(tell(lan.log.at(-1)!).said, /circling stops/);
  // Known addresses don't circle, even in a loop.
  assert.equal(last("A>C C>A B>* in A>C").e.endless, false);
  // Any flooded frame does.
  assert.equal(last("in A>C").e.endless, true);
});

test("a switch never sends a frame back out of the port it came in on", () => {
  assert.deepEqual(handle(new Map([["C", 3]]), "A", "C", 3), { out: [], knew: true });
  assert.deepEqual(handle(new Map(), "A", "C", 3).out, [1, 2, 4]);
});

test("every reachable state draws and reads cleanly", () => {
  const words = ["A>B", "A>C", "A>*", "B>A", "B>*", "C>A", "C>B", "C>*", "C@1", "C@2", "C@3", "in", "out", "wait"];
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
  assert.match(render(), /got it/);
  assert.equal(controls().match(/<button/g)!.length, 16);
});

export type { Sw };
