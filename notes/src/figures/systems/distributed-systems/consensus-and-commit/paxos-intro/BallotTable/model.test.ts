import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { chosen, empty, GOALS, open, parse, play, replay, say, type Table } from "./model.ts";

const NOTE = "systems/distributed-systems/consensus-and-commit/paxos-intro";
const file = new URL(`../../../../../../../content/${NOTE}-experiments/vote-tables.json`, import.meta.url);

const key = (t: Table) =>
  JSON.stringify([t.servers, t.ballots.map((b) => [[...b.promises].sort((a, c) => a.server - c.server), b.offer, [...b.votes].sort()])]);
const votes = (t: Table) =>
  t.ballots.flatMap((b, i) => b.votes.map((s) => `${i + 1}${s}${b.offer![0]}`)).sort().join("");

/** Every table that taps can reach, with one shortest way to each. */
function search(start: Table, wipes = 0) {
  const seen = new Map([[key(start) + 0, start]]);
  let layer = [start];
  while (layer.length) {
    const next: Table[] = [];
    for (const t of layer) {
      const moves = [1, 2, 3].flatMap((b) => [1, 2, 3].map((s) => `${b}${s}`));
      if (t.wiped.length < wipes) moves.push("w1", "w2", "w3");
      for (const m of moves) {
        const u = play(t, m);
        const k = key(u) + u.wiped.length;
        if (u === t || seen.has(k)) continue;
        seen.set(k, u);
        next.push(u);
      }
    }
    layer = next;
  }
  return [...seen.values()];
}
const all = search(empty());

test("taps reach exactly the vote tables that free-running messages reach", () => {
  assert.ok(existsSync(file), file.pathname);
  const expected = JSON.parse(readFileSync(file, "utf8")).tables as string[];
  assert.deepEqual([...new Set(all.map(votes))].sort(), expected.sort());
});

test("no order of taps chooses two values", () => {
  assert.equal(all.filter((t) => chosen(t).length > 1).length, 0);
});

test("four of the five goals can be reached, and two chosen values can't", () => {
  const shortest = GOALS.map((g) => all.find(g.met)?.moves.join(" ") ?? null);
  console.log(all.length, "tables;", shortest);
  assert.deepEqual(shortest.map(Boolean), [true, true, false, true, true]);
});

test("one wiped disk is enough for two chosen values, whichever voter it hits", () => {
  const start = replay(parse("11 12 11 12"));
  const best = search(start, 1).find((t) => chosen(t).length > 1)!;
  console.log("after the choice:", best.moves.slice(4).join(" "));
  assert.equal(best.moves.length, 9);
  // Wiping the server that never voted changes nothing.
  const idle = search(play(start, "w3"), 1).filter((t) => t.wiped.length === 1);
  assert.equal(idle.filter((t) => chosen(t).length > 1).length, 0);
});

test("states the text sets", () => {
  const t = replay(parse("11 12 11 12 23"));
  assert.equal(open(t, 1, 3), null);
  for (const s of [1, 2]) assert.equal(play(t, `2${s}`).ballots[1].offer, "A");
  // A in ballot 1 at S1, B in ballot 2 at S2; ballot 3 hears both.
  const clash = replay(parse("11 12 11 22 23 22 31 32"));
  assert.equal(clash.ballots[2].offer, "B");
  assert.match(say(clash), /highest ballot reported is 2, with B/);
  // One server, two values.
  const mind = replay(parse("11 12 11 22 23 21"));
  assert.deepEqual([mind.ballots[0].votes, mind.ballots[0].offer], [[1], "A"]);
  assert.deepEqual([mind.ballots[1].votes, mind.ballots[1].offer], [[1], "B"]);
  // A on S1 and S3, in two ballots: not chosen, and a ballot that hears S1 and S2 would propose B.
  const apart = replay(parse("11 12 11 22 23 22 31 33 33"));
  assert.deepEqual(apart.servers.map((s) => s.accepted), [{ ballot: 1, value: "A" }, { ballot: 2, value: "B" }, { ballot: 3, value: "A" }]);
  assert.deepEqual(chosen(apart), []);
  // A forgotten promise alone: S1 had accepted nothing when it was wiped.
  const promise = replay(parse("11 12 21 w1"), 2);
  assert.equal(promise.servers[1].accepted ?? promise.servers[0].accepted, null);
  const done = parse("11 12").reduce(play, promise);
  assert.deepEqual(chosen(done), ["A"]);
  assert.deepEqual(chosen(parse("23 21 23").reduce(play, done)), ["A", "B"]);
  // With the disk intact, S1 refuses ballot 1 and only B can be chosen.
  assert.equal(open(replay(parse("11 12 21"), 2), 1, 1), null);
  // Every sentence can be written for every table.
  for (const u of all) if (u.moves.length) assert.doesNotMatch(say(u), /undefined|null|NaN/);
});

test("the tables the page opens with show what the text says", () => {
  const ends = (moves: string, ballots = 3) => replay(parse(moves), ballots);
  assert.match(say(ends("11 12 11 12 23 22", 2)), /reports A, accepted in ballot 1\. Ballot 2 must propose A/);
  assert.equal(ends("11 12 11 22 23 22 31 33").ballots[2].offer, "A");
  assert.deepEqual(chosen(ends("11 12 11 12 w1 21 23 21 23", 2)), ["A", "B"]);
  assert.deepEqual(chosen(ends("11 12 21 w1 11 12 23 21 23", 2)), ["A", "B"]);
  const apart = ends("11 12 11 22 23 22 31 33 33");
  assert.deepEqual(GOALS.filter((g) => g.met(apart)).map((g) => g.id), ["full"]);
  const met = (moves: string, id: string) => assert.ok(GOALS.find((g) => g.id === id)!.met(ends(moves)), id);
  met("11 12 11 12 22 23 22 23", "other");
  met("11 12 11 22 23 21", "changed");
  met("11 12 21 22 31 32", "duel");
});
