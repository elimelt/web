import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Connection, HEADER, MSS, OFFER, ONE_WAY, ROOM } from "./model.ts";
import { ASLEEP, LONGEST, SPAN, marks, opening, render, status, tally } from "./render.ts";

const lab = new URL("../../../../../../../content/systems/networks/4-transport/flow-control-lab/", import.meta.url);
interface Row { t: number; from: string; seq?: number; len?: number; ack?: number; window?: number }
interface Run { seconds: number; calls: { t: number; asked: number; got: number }[]; lose_opening: number; packets: { sender: Row[]; receiver: Row[] } }
const runs = JSON.parse(readFileSync(new URL("results_reader.json", lab), "utf8")).runs as Record<string, Run>;

// The recordings count from accept(), one trip after the model's first segment.
function replay(run: Run, exact = true): Connection {
  const c = new Connection();
  c.loseNext = run.lose_opening > 0;
  for (const call of run.calls) {
    c.advance(call.t * 1000 + ONE_WAY);
    const got = c.recv(call.asked);
    if (exact) assert.equal(got, call.got, `recv at ${call.t}`);
  }
  c.advance(run.seconds * 1000);
  return c;
}

for (const name of ["asleep", "read-all", "update-lost", "sips"]) {
  test(`Linux 6.18 did the same: ${name}`, () => {
    const run = runs[name];
    const c = replay(run);
    const until = run.seconds - 1;

    // The same bytes in the same segments, at the same moments.
    const data = run.packets.sender.filter((p) => p.len && p.t < until);
    const ours = c.packets.filter((p) => p.kind === "data" && p.sent / 1000 - 0.3 < until);
    assert.deepEqual(ours.map((p) => [p.seq, p.len]), data.map((p) => [p.seq, p.len]));
    // After a lost update the moment depends on the probe, whose timer Linux rounds up.
    const slack = name === "update-lost" ? 600 : 40;
    ours.forEach((p, i) => assert.ok(Math.abs(p.sent - ONE_WAY - data[i].t * 1000) < slack, `segment ${i}`));

    // The same updates: ACKs that acknowledge nothing new and offer more.
    const acks = run.packets.receiver.filter((p) => p.from === "receiver" && p.t > 0.5);
    const said = acks.filter((p, i) => i && p.ack === acks[i - 1].ack && p.window! > acks[i - 1].window!);
    const updates = c.packets.filter((p) => p.kind === "update");
    assert.deepEqual(updates.map((p) => [p.seq, p.window]), said.map((p) => [p.ack, p.window]));
    updates.forEach((p, i) => assert.ok(Math.abs(p.sent - ONE_WAY - said[i].t * 1000) < 15, `update ${i}`));

    // As many probes, each within 6% of its wait.
    const quiet = (p: Row) => p.from === "sender" && !p.len && p.t > 0.5 && p.t < until;
    const probes = run.packets.sender.filter(quiet).map((p) => p.t * 1000);
    const mine = c.packets.filter((p) => p.kind === "probe" && p.sent - ONE_WAY < until * 1000).map((p) => p.sent - ONE_WAY);
    assert.equal(mine.length, probes.length);
    mine.forEach((t, i) => assert.ok(Math.abs(t - probes[i]) < 0.06 * probes[i], `probe ${i}: ${t} ${probes[i]}`));
  });
}

test("read at once, the connection moves one window a round trip", () => {
  const { packets } = runs.busy;
  const c = replay(runs.busy, false);
  const rate = (rows: { t: number; len: number }[]) => rows.filter((r) => r.t >= 7 && r.t < 11.8).reduce((a, r) => a + r.len, 0) / 4.8;
  const theirs = rate(packets.receiver.filter((p) => p.len).map((p) => ({ t: p.t, len: p.len! })));
  const ours = rate(c.packets.filter((p) => p.kind === "data").map((p) => ({ t: p.due / 1000 - 0.3, len: p.len })));
  const bound = OFFER / 0.6;
  for (const r of [theirs, ours]) assert.ok(r > 0.9 * bound && r < 1.12 * bound, `${r} against ${bound}`);
});

test("random programs never overfill the buffer, and no offer is taken back", () => {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let run = 0; run < 300; run++) {
    const c = new Connection();
    c.eager = run % 3 === 0;
    let edge = 0;
    let wrote = 0;
    for (let i = 0; i < 120; i++) {
      c.advance(c.now + random() * 900);
      if (random() < 0.1) c.loseNext = true;
      if (random() < 0.7) c.recv(random() < 0.5 ? 200 : Math.floor(random() * 30_000));
      assert.ok(c.free >= 0 && c.free <= ROOM);
      for (const p of c.packets.slice(wrote)) {
        if (p.from === "receiver") {
          assert.ok(p.seq + p.window >= edge);
          edge = p.seq + p.window;
        } else if (p.len) assert.ok(c.eager || p.len === MSS);
      }
      wrote = c.packets.length;
    }
    // Whatever was lost, an emptied buffer is full again within one probe interval and a few trips.
    c.loseNext = false;
    c.recv(ROOM);
    c.advance(c.now + 125_000);
    assert.ok(c.free < MSS, `run ${run}: ${c.free} free`);
  }
});

test("announcing every byte turns 30 small reads into 30 small segments", () => {
  const sip = (eager: boolean) => {
    const c = opening();
    c.eager = eager;
    for (let i = 0; i < 30; i++) {
      c.recv(200);
      c.advance(c.now + 300);
    }
    c.advance(c.now + 700);
    return c.packets.filter((p) => p.kind === "data" && p.sent > ASLEEP).map((p) => p.len);
  };
  assert.deepEqual(sip(true), Array(30).fill(200));
  assert.deepEqual(sip(false), Array(4).fill(MSS));
  assert.equal(30 * HEADER, 1560);
});

test("the opening picture and the words under it", () => {
  const c = opening();
  assert.equal(c.free, 0);
  assert.equal(c.lastHeard, 0);
  assert.equal(c.packets.filter((p) => p.kind === "probe").length, 2);
  assert.match(status(c).text, /full/);
  assert.match(tally(c), /14 segments/);
  assert.ok(SPAN >= ASLEEP);
  assert.doesNotMatch(render(), /NaN|undefined|Infinity/);
  c.loseNext = true;
  c.recv(65536);
  c.advance(c.now + 1000);
  assert.match(status(c).text, /was lost/);
  const sips = opening();
  sips.recv(200);
  assert.match(status(sips).text, /no window update is sent/);
  // A trickle is not rounded down to nothing.
  for (let i = 0; i < 30; i++) {
    sips.recv(200);
    sips.advance(sips.now + 300);
  }
  assert.match(tally(sips), /less than 0\.01 Mbit\/s/);
});

test("no message is longer than the ones that keep its room", () => {
  const most = (all: string[]) => Math.max(...all.map((s) => s.length));
  let seed = 11;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let run = 0; run < 60; run++) {
    const c = opening();
    c.eager = run % 3 === 0;
    c.greedy = run % 4 === 0;
    for (let i = 0; i < 300; i++) {
      if (random() < 0.05) c.loseNext = true;
      if (random() < 0.2) c.recv(random() < 0.6 ? 200 : 65536);
      c.advance(c.now + random() * 600);
      const s = status(c);
      assert.ok(`${s.text} ${s.wait}`.length <= most(LONGEST.status), s.text);
      assert.ok(tally(c).length <= most(LONGEST.tally), tally(c));
    }
  }
});

test("the word at a lost update stays inside the drawing", () => {
  const c = opening();
  c.loseNext = true;
  c.recv(65536);
  c.advance(c.now + 200);
  assert.match(marks(c), /fc-cross fc-late/);
  c.advance(c.now + 3000);
  assert.match(marks(c), /class="fc-cross"/);
});

test("a program that reads on arrival gets one window a round trip, as the text says", () => {
  const c = opening();
  c.recv(65536);
  c.greedy = true;
  c.advance(ASLEEP + 2 * SPAN);
  const seen = c.packets.filter((p) => p.kind === "data" && p.due > c.now - SPAN && p.due <= c.now);
  const mbit = (seen.length * MSS * 8) / SPAN / 1000;
  assert.ok(Math.abs(mbit - (OFFER * 8) / 600 / 1000) < 0.01, `${mbit}`);
  assert.match(tally(c), /0\.2[456] Mbit\/s on a 10 Mbit\/s link\./);
  assert.equal(c.free, ROOM);
  // One window is on the link for about 16 of every 600 ms.
  assert.equal(Math.round((13 * (MSS + HEADER)) / 1250), 16);
});

test("the moments that the text names after a read", () => {
  const first = (lose: boolean) => {
    const c = opening();
    c.loseNext = lose;
    c.recv(65536);
    c.advance(ASLEEP + 8000);
    const after = (kind: string) => c.packets.find((p) => p.kind === kind && p.sent > ASLEEP)!;
    return { data: (after("data").due - ASLEEP) / 1000, probe: (after("probe").sent - ASLEEP) / 1000 };
  };
  assert.equal(first(false).data.toFixed(1), "0.6");
  assert.equal(first(true).probe.toFixed(1), "4.4");
  assert.equal(first(true).data.toFixed(1), "5.3");
  assert.ok(first(true).probe < first(true).data);
  // The eighth small read is the first that is announced.
  const c = opening();
  const said: number[] = [];
  for (let i = 1; i <= 8; i++) {
    c.recv(200);
    if (c.packets.at(-1)!.kind === "update") said.push(i);
    c.advance(c.now + 300);
  }
  assert.deepEqual(said, [8]);
});
