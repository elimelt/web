import assert from "node:assert/strict";
import { test } from "node:test";
import * as sim from "../../../../../../../content/systems/distributed-systems/consensus-and-commit/raft-experiments/message-sim.ts";
import { append, commit, grants } from "../../../../../../../content/systems/distributed-systems/consensus-and-commit/raft-experiments/rules.ts";
import { allowed, start, step, winners } from "./model.ts";
import type { Move, State } from "./model.ts";
import { sentence } from "./render.ts";
import { crash, old } from "../puzzles.ts";

/** A breadth-first search stops here; what it saw is every state up to some number of moves. */
const LIMIT = 30_000;
const servers = [0, 1, 2, 3, 4];
const moves: Move[] = [{ type: "write" }, ...(["crash", "restart", "elect", "copy"] as const).flatMap((type) => servers.map((server) => ({ type, server })))];
const e = (...terms: number[]) => terms.map((term) => ({ term }));
const terms = (s: State) => s.servers.map((x) => x.log.map((y) => y.term).join(""));

function rng(seed: number) {
  let x = seed;
  return () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) >>> 8) / 2 ** 24;
}

/** Every state reachable with logs and terms up to a limit, shortest first. */
function explore(from: State, length: number, term: number, visit: (s: State, path: Move[]) => boolean | void) {
  const key = (s: State) => JSON.stringify([s.servers, s.leader, s.stored, s.committed, s.promised, s.lost]);
  const seen = new Set([key(from)]);
  let layer: [State, Move[]][] = [[from, []]];
  while (layer.length && seen.size < LIMIT) {
    const next: typeof layer = [];
    for (const [s, path] of layer)
      for (const m of moves) {
        if (!allowed(s, m)) continue;
        const t = step(s, m);
        if (t.servers.some((x) => x.log.length > length || x.term > term)) continue;
        const k = key(t);
        if (seen.has(k)) continue;
        seen.add(k);
        const p = [...path, m];
        if (visit(t, p)) return seen.size;
        next.push([t, p]);
      }
    layer = next;
  }
  return seen.size;
}

test("Raft never loses a committed entry, in every state a few moves from three starts", () => {
  // From an empty cluster in term 1, and from both puzzles with Raft's rule.
  for (const [name, from, length, term] of [
    ["empty", start([[], [], [], [], []], 0, 1, 0, "own"), 3, 4],
    ["crash", crash(), 6, 6],
    ["old", { ...old(), rule: "own" as const }, 6, 7],
  ] as const) {
    let depth = 0;
    const n = explore(from, length, term, (s, path) => {
      depth = path.length;
      assert.deepEqual(s.lost, []);
      // Whoever could win holds everything that was committed.
      for (const w of winners(s)) assert.deepEqual(s.servers[w].log.slice(0, s.promised.length).map((x) => x.term), s.promised);
    });
    console.log(`${name}: ${n} states, up to ${depth} moves`);
    assert.ok(n >= LIMIT);
  }
});

test("Raft never loses a committed entry in long random runs", () => {
  for (let seed = 1; seed <= 300; seed++) {
    const random = rng(seed);
    let s: State = seed % 2 ? crash() : { ...old(), rule: "own" };
    for (let k = 0; k < 150; k++) {
      const legal = moves.filter((m) => allowed(s, m));
      s = step(s, legal[Math.floor(random() * legal.length)]);
      assert.deepEqual(s.lost, []);
    }
  }
});

test("counting any entry loses one in three moves", () => {
  let path: Move[] = [];
  explore(old(), 3, 6, (s, p) => {
    path = p;
    return s.lost.length > 0;
  });
  assert.equal(path.length, 3);
  assert.deepEqual(path.map((m) => m.type), ["copy", "crash", "elect"]);
  assert.equal((path[2] as { server: number }).server, 4);
});

test("the moves do what the messages of Raft would do", () => {
  // Play random moves here and, message by message, in the older simulator.
  let played = 0;
  let losses = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const random = rng(seed);
    const rule = seed % 2 ? "own" : "any";
    let s: State = { ...(seed % 4 < 2 ? crash() : old()), rule };
    let r = reference(s);
    for (let k = 0; k < 40; k++) {
      const legal = moves.filter((m) => allowed(s, m));
      const m = legal[Math.floor(random() * legal.length)];
      const { leader } = s;
      s = step(s, m);
      r = replay(r, m, s, leader!);
      played++;
      assert.deepEqual(r.servers.map((x) => x.log.map((y) => y.term).join("")), terms(s), `seed ${seed} move ${k} ${JSON.stringify(m)}`);
      assert.equal(sim.currentLeader(r), s.leader, `leader, seed ${seed} move ${k}`);
      assert.equal(Math.max(...r.commits.map((c) => c.index)), s.promised.length, `commit, seed ${seed} move ${k}`);
      if (rule === "own") assert.deepEqual(r.violations, []);
      // Both must call the first loss at the same move; after it, neither claims to be Raft.
      const broken = r.violations.some((v) => v.startsWith("Leader Completeness"));
      assert.equal(broken, s.lost.length > 0, `loss, seed ${seed} move ${k}`);
      if (broken) {
        losses++;
        break;
      }
    }
  }
  console.log(`${played} moves compared, ${losses} runs that lost an entry`);
  assert.ok(losses >= 5);
});

function reference(s: State): sim.Sim {
  const r = sim.initial({ unsafeCommit: s.rule === "any" });
  const { term } = s.servers[s.leader!];
  s.servers.forEach((x, i) => {
    r.servers[i].log = x.log.map((y, k) => ({ term: y.term, cmd: `${y.term}.${k}` }));
    r.servers[i].term = term;
    r.servers[i].votedFor = s.leader;
  });
  const l = r.servers[s.leader!];
  l.role = "leader";
  l.matchIndex = [...s.stored];
  l.nextIndex = l.nextIndex.map(() => l.log.length + 1);
  l.commitIndex = s.promised.length;
  s.promised.forEach((t, k) => r.commits.push({ index: k + 1, term: t, cmd: `${t}.${k}`, by: 0, inTerm: t }));
  r.leaders = { [term]: s.leader! };
  return quiet(r);
}
/** No timer fires unless a move asks for it. */
function quiet(s: sim.Sim): sim.Sim {
  for (const v of s.servers) {
    v.electionDue = Infinity;
    v.heartbeatDue = Infinity;
  }
  return s;
}
const drain = (s: sim.Sim) => sim.settle(s, () => false, () => true);

function replay(r: sim.Sim, m: Move, after: State, leader: number): sim.Sim {
  if (m.type === "write") return quiet(drain(sim.step(r, { type: "client", server: leader })));
  if (m.type === "crash" || m.type === "restart") return quiet(drain(sim.step(r, { type: m.type, server: m.server })));
  if (m.type === "copy") {
    // A heartbeat to that follower, and whatever repair follows from it.
    r.servers[leader].heartbeatDue = -1;
    r = sim.step(r, { type: "next" });
    const pair = [leader, m.server];
    return quiet(sim.settle(r, (x) => pair.includes(x.from) && pair.includes(x.to), (x) => !(pair.includes(x.from) && pair.includes(x.to))));
  }
  // Timers fire without anyone hearing until the term is the one wanted.
  const want = after.servers[m.server].term;
  while (r.servers[m.server].term < want - 1) r = drain(sim.step(r, { type: "timeout", server: m.server }));
  r = sim.step(r, { type: "timeout", server: m.server });
  const vote = (x: sim.Msg) => x.type === "RequestVote" || x.type === "RequestVoteReply";
  return quiet(sim.settle(r, vote, (x) => !vote(x)));
}

test("the printed rules, against plain readings of the paper", () => {
  const random = rng(7);
  const log = () => {
    const l: number[] = [];
    for (let t = 1, n = Math.floor(random() * 5); l.length < n; ) random() < 0.4 ? t++ : l.push(t);
    return l;
  };
  for (let i = 0; i < 5000; i++) {
    const [a, b] = [log(), log()];
    // As numbers: last term first, then length.
    assert.equal(grants(e(...a), e(...b)), (b.at(-1) ?? 0) * 100 + b.length >= (a.at(-1) ?? 0) * 100 + a.length);
    const prev = Math.floor(random() * (b.length + 1));
    const got = append(e(...a), prev, b[prev - 1] ?? 0, e(...b.slice(prev)));
    const fits = prev === 0 || a[prev - 1] === b[prev - 1];
    assert.equal(got === null, !fits);
    if (got) {
      const clash = b.some((t, k) => k >= prev && k < a.length && a[k] !== t);
      const want = a.slice(0, prev).concat(b.slice(prev), clash || b.length >= a.length ? [] : a.slice(b.length));
      assert.deepEqual(got.map((x) => x.term), want);
    }
    const stored = [0, 1, 2, 3, 4].map(() => Math.floor(random() * (b.length + 1)));
    // No entry in a leader's log is newer than its own term.
    const term = (b.at(-1) ?? 0) + Math.floor(random() * 2);
    let want = 0;
    for (let n = 1; n <= b.length; n++) if (b[n - 1] === term && stored.filter((x) => x >= n).length >= 3) want = n;
    assert.equal(commit(e(...b), term, stored, 0), want);
  }
});

test("what the text says about the figures", () => {
  // Servers from 0 here, from 1 on the page.
  const play = (s: State, ...ms: (Move["type"] | [Move["type"], number])[]) =>
    ms.reduce((t, m) => {
      const move = (typeof m === "string" ? { type: m } : { type: m[0], server: m[1] }) as Move;
      assert.ok(allowed(t, move));
      return step(t, move);
    }, s);
  // S3 wins without the fourth entry and overwrites S2's copy.
  assert.deepEqual(terms(play(crash(), ["crash", 0], ["elect", 2], "write", ["copy", 1])).slice(1, 3), ["1123", "1123"]);
  // Neither server without the third entry can win.
  for (const c of [3, 4]) assert.equal(play(crash(), ["crash", 0], ["elect", c]).leader, null);
  // S2 can win too. Copies of the fourth entry alone don't commit it, and the figure says why.
  let s = play(crash(), ["crash", 0], ["elect", 1], ["copy", 2], ["copy", 3]);
  assert.equal(s.promised.length, 3);
  assert.match(sentence(s), /S2 now counts 3 copies of entry 4, but it isn’t from term 3, so it isn’t committed/);
  s = play(s, "write", ["copy", 2], ["copy", 3]);
  assert.equal(s.promised.length, 5);
  // Under Raft's rule both old and new entry are committed together, and S5 can't win.
  s = play({ ...old(), rule: "own" }, ["copy", 2], "write", ["copy", 1]);
  assert.equal(s.promised.length, 1);
  s = play(s, ["copy", 2]);
  assert.deepEqual([s.promised.length, winners(s).includes(4)], [3, false]);
});
