import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { BOUND, LOG, OFFSETS, SERVERS, backwards, chain, compareVectors, influence, merged, stamp, verdicts, type Event, type Line } from "./model.ts";

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** A random run: local lines and messages among n servers, at whole ms. */
function randomRun(seed: number, n: number, bound: number): { events: Event[]; offsets: number[] } {
  const r = rng(seed);
  const pick = (k: number) => Math.floor(r() * k);
  const offsets = Array.from({ length: n }, () => pick(2 * bound + 1) - bound);
  const events: Event[] = [];
  const used = new Set<string>();
  const add = (e: Event) => {
    if (used.has(`${e.server}@${e.t}`)) return false;
    used.add(`${e.server}@${e.t}`);
    events.push(e);
    return true;
  };
  for (let i = 0; i < 30; i++) {
    const server = pick(n);
    const t = pick(120);
    if (!add({ id: `e${i}`, server, t, text: "" }) || r() < 0.4) continue;
    add({ id: `r${i}`, server: (server + 1 + pick(n - 1)) % n, t: t + 1 + pick(25), text: "", from: `e${i}` });
  }
  events.sort((a, b) => a.t - b.t || a.server - b.server);
  return { events, offsets };
}

/** Reachability by Floyd and Warshall, sharing no code with stamp(). */
function reach(events: Event[]): boolean[][] {
  const n = events.length;
  const m = events.map((a, i) => events.map((b, j) => (a.server === b.server && i < j) || b.from === a.id));
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) if (m[i][k]) for (let j = 0; j < n; j++) if (m[k][j]) m[i][j] = true;
  return m;
}

const RUNS = Array.from({ length: 200 }, (_, i) => randomRun(i + 1, 2 + (i % 4), 20));

test("the past, vector and Lamport stamps match reachability in 200 random runs", () => {
  for (const { events, offsets } of RUNS) {
    const lines = stamp(events, offsets);
    const m = reach(events);
    // Longest chain ending at each line, from the reachability matrix.
    const longest = events.map(() => 1);
    for (let j = 0; j < events.length; j++) for (let i = 0; i < j; i++) if (m[i][j]) longest[j] = Math.max(longest[j], longest[i] + 1);
    lines.forEach((a, i) => {
      assert.equal(a.lamport, longest[i]);
      for (let s = 0; s < offsets.length; s++) {
        const seen = lines.filter((b, j) => b.server === s && (j === i || m[j][i]));
        assert.equal(a.vector[s], seen.length);
        // What is seen of a server is always the top of its log.
        const log = lines.filter((b) => b.server === s);
        assert.deepEqual(seen.map((b) => b.id), log.slice(0, seen.length).map((b) => b.id));
      }
      lines.forEach((b, j) => {
        const want = i === j ? "same" : m[i][j] ? "before" : m[j][i] ? "after" : "neither";
        assert.equal(compareVectors(a.vector, b.vector), want);
        assert.equal(influence(a, b), want);
        const path = chain(lines, a.id, b.id);
        assert.equal(path.length > 0, want === "before" || want === "same");
        for (let k = 1; k < path.length; k++) assert.ok(lines.find((l) => l.id === path[k])!.prev.includes(path[k - 1]));
      });
    });
  }
});

test("hybrid stamps respect every chain, never trail the server's clock and never lead by more than the clocks are apart", () => {
  for (const { events, offsets } of RUNS) {
    const lines = stamp(events, offsets);
    const spread = Math.max(...offsets) - Math.min(...offsets);
    for (const b of lines) {
      assert.ok(b.hybrid.l >= b.clock && b.hybrid.l - b.clock <= spread);
      // l is the largest clock reading in the line's past, itself included.
      assert.equal(b.hybrid.l, Math.max(b.clock, ...lines.filter((a) => b.past.has(a.id)).map((a) => a.clock)));
      for (const a of lines) if (b.past.has(a.id)) assert.ok(a.hybrid.l < b.hybrid.l || (a.hybrid.l === b.hybrid.l && a.hybrid.c < b.hybrid.c));
    }
  }
});

test("only the bare clock is ever wrong, and only the vector always settles influence", () => {
  let wrong = 0;
  for (const run of [{ events: LOG, offsets: OFFSETS, bound: BOUND }, ...RUNS.map((r) => ({ ...r, bound: 20 }))]) {
    const lines = stamp(run.events, run.offsets);
    for (const x of lines) for (const y of lines) {
      if (x.id === y.id || x.t === y.t) continue;
      const relation = influence(x, y);
      for (const v of verdicts(x, y, run.bound)) {
        if (v.name === "Server’s clock") wrong += Number(v.first.is === "wrong");
        else assert.notEqual(v.first.is, "wrong");
        if (v.cause.text === "X didn’t cause Y") assert.notEqual(relation, "before");
        if (v.cause.text === "Y didn’t cause X") assert.notEqual(relation, "after");
        if (v.cause.text === "neither could") assert.equal(relation, "neither");
        if (v.name === "Vector") assert.equal(v.cause.is, "right");
      }
    }
  }
  assert.ok(wrong > 0);
});

test("every claim the text makes about the log", () => {
  const at = (offset: number) => stamp(LOG, [0, 0, offset]);
  const lines = at(-15);
  const by = (id: string) => lines.find((l) => l.id === id)!;
  assert.equal(by("c2").clock, 112);
  assert.equal(by("b2").clock, 120);
  assert.deepEqual(backwards(lines).map((m) => m.receive.id), ["c2"]);
  // Which clock errors show at all.
  const quiet = Array.from({ length: 51 }, (_, i) => i - 25).filter((o) => backwards(at(o)).length === 0);
  assert.deepEqual([quiet[0], quiet.at(-1), quiet.length], [-6, 5, 12]);
  // 5 ms slow: nothing looks wrong, and the thumbnail is still listed before dog.jpg.
  const order = merged(at(-5)).map((l) => l.id);
  assert.ok(order.indexOf("c2") < order.indexOf("a3") && LOG.findIndex((e) => e.id === "a3") < LOG.findIndex((e) => e.id === "c2"));
  assert.deepEqual(by("c3").vector, [2, 2, 3]);
  assert.deepEqual(by("a3").vector, [3, 0, 0]);
  assert.equal(by("c3").past.size, 6);
  assert.equal(influence(by("a3"), by("c3")), "neither");
  assert.equal(influence(by("c1"), by("c3")), "before");
  assert.deepEqual([by("a3").lamport, by("c3").lamport], [3, 6]);
  assert.deepEqual(by("c2").hybrid, { l: 120, c: 1 });
  assert.deepEqual(by("c3").hybrid, { l: 120, c: 2 });
  assert.deepEqual(by("c4").hybrid, { l: 121, c: 0 });
  assert.equal(SERVERS.length, 3);
  // The chain that gives "disk full" its 6.
  assert.deepEqual(chain(lines, "a1", "c3"), ["a1", "a2", "b1", "b2", "c2", "c3"]);
  // Backup and dog.jpg: the readings are further apart than two bounds.
  assert.equal(by("a3").clock - by("c1").clock, 32);
  const row = (name: string) => verdicts(by("c1"), by("a3")).find((v) => v.name === name)!;
  assert.deepEqual([row("Clock ± 15 ms").first.is, row("Hybrid").first.is, row("Vector").first.is], ["right", "right", "silent"]);
});

test("a copy of all lines stamped up to a time holds every cause under hybrid stamps, and not under the servers' clocks", () => {
  const whole = (lines: Line[], inside: (l: Line) => boolean) => lines.filter(inside).every((l) => [...l.past].every((id) => inside(lines.find((o) => o.id === id)!)));
  const lines = stamp(LOG, OFFSETS);
  const kept = lines.filter((l) => l.clock <= 115).map((l) => l.id);
  assert.ok(kept.includes("c2") && !kept.includes("b2"));
  assert.ok(!whole(lines, (l) => l.clock <= 115));
  for (const { events, offsets } of [{ events: LOG, offsets: OFFSETS }, ...RUNS]) {
    const run = stamp(events, offsets);
    for (let t = 60; t <= 300; t++) assert.ok(whole(run, (l) => l.hybrid.l <= t));
  }
});

test("a clock 3 s fast moves the store's and api's stamps by 3 s, a clock 3 s slow puts nobody ahead of the true time", () => {
  const at = (resize: number) => new Map(stamp(LOG, [0, resize, -15]).map((l) => [l.id, l.hybrid.l]));
  assert.deepEqual(["c2", "c3", "c5", "a4"].map((id) => at(3000).get(id)), [3120, 3120, 3120, 3147]);
  for (const id of ["c1", "c2", "c3", "c4", "c5", "a1", "a2", "a3", "a4"]) assert.equal(at(-3000).get(id)! - LOG.find((e) => e.id === id)!.t - 100 <= 0, true);
});

/** The run of the fold "Why not fewer counts": f of i hears of every e but e of i. */
function crown(n: number): Event[] {
  const out: Event[] = Array.from({ length: n }, (_, i) => ({ id: `e${i}`, server: i, t: 1, text: "" }));
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (j !== i) out.push({ id: `s${j}>${i}`, server: j, t: 2, text: "" });
  for (let i = 0; i < n; i++) {
    const at = (i + 1) % n;
    for (let j = 0; j < n; j++) if (j !== i && j !== at) out.push({ id: `r${j}>${i}`, server: at, t: 3, text: "", from: `s${j}>${i}` });
    out.push({ id: `f${i}`, server: at, t: 4, text: "" });
  }
  return out.sort((a, b) => a.t - b.t);
}

test("the fold's run exists for any number of servers, and two counts can't stamp it for three", () => {
  for (let n = 2; n <= 6; n++) {
    const lines = stamp(crown(n), new Array(n).fill(0));
    const by = new Map(lines.map((l) => [l.id, l]));
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) assert.equal(influence(by.get(`e${i}`)!, by.get(`f${j}`)!), i === j ? "neither" : "before");
  }
  // Every way to order the six events in each of two entries.
  const orders = (xs: number[]): number[][] => (xs.length ? xs.flatMap((x) => orders(xs.filter((y) => y !== x)).map((r) => [x, ...r])) : [[]]);
  const ranks = orders([0, 1, 2, 3, 4, 5]).filter((r) => [0, 1, 2].every((i) => [0, 1, 2].every((j) => i === j || r[i] < r[3 + j])));
  // In one entry, at most one e of i can rank above its f of i, so two entries never cover three.
  for (const r of ranks) assert.ok([0, 1, 2].filter((i) => r[i] > r[3 + i]).length <= 1);
  assert.ok(ranks.length > 0);
});

const has = (cmd: string): boolean => {
  try {
    execFileSync(cmd, ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

test("the printed Java classes give the same stamps in 200 random runs", { skip: !has("javac") && "no javac here" }, () => {
  const src = path.resolve(import.meta.dirname, "../../../../../../../content/systems/distributed-systems/foundations/clocks-experiments");
  const out = mkdtempSync(path.join(tmpdir(), "clocks-"));
  try {
    execFileSync("javac", ["-d", out, ...["VectorClock", "HybridClock", "Replay"].map((c) => path.join(src, `${c}.java`))], { stdio: ["ignore", "ignore", "inherit"] });
    // n events, then one line each: server, clock, index of the sender or -1.
    const input = RUNS.map(({ events, offsets }) =>
      [`${offsets.length} ${events.length}`, ...stamp(events, offsets).map((l) => `${l.server} ${l.clock} ${events.findIndex((e) => e.id === l.from)}`)].join("\n"),
    ).join("\n");
    const got = execFileSync("java", ["-cp", out, "Replay"], { input, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["pipe", "pipe", "ignore"] }).trim().split("\n");
    const want = RUNS.flatMap(({ events, offsets }) => {
      const lines = stamp(events, offsets);
      return lines.map((l) => `${l.vector.join(",")} ${l.hybrid.l}.${l.hybrid.c} ${lines.map((o) => Number(o.past.has(l.id))).join("")}`);
    });
    assert.deepEqual(got, want);
  } finally {
    rmSync(out, { recursive: true });
  }
});
