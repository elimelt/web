import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { EXPERIMENTS, RIVALS, parse, struck, worth } from "./model.ts";
import { render, statusHtml } from "./render.ts";

const DATA = "content/systems/research/methods/strong-inference-experiments/";

// Each explanation again, as a rule for how long one request takes.
type Setup = { writes: number; nodelay?: boolean; quickack?: boolean };
const SETUPS: Record<string, Setup> = {
  again: { writes: 2 },
  quickack: { writes: 2, quickack: true },
  four: { writes: 4 },
  one: { writes: 1 },
  nodelay: { writes: 2, nodelay: true },
};
const MS: Record<string, (s: Setup) => number> = {
  server: () => 44,
  pause: (s) => 44 * (s.writes - 1),
  loss: () => 44,
  timer: (s) => (s.nodelay ? 0 : 44),
  // Later small writes travel together once the first is acknowledged, so there is one wait.
  ack: (s) => (s.writes > 1 && !s.nodelay && !s.quickack ? 44 : 0),
};

test("predictions follow from the rules", () => {
  for (const r of RIVALS) {
    for (const [id, setup] of Object.entries(SETUPS)) {
      const ms = MS[r.id](setup);
      assert.equal(r.predicts[id], ms ? `${ms} ms` : "fast", `${r.id} ${id}`);
    }
    assert.equal(r.predicts.resent, r.id === "loss" ? "200" : "0");
  }
});

test("results are the recorded ones", () => {
  const LINE: Record<string, string> = { again: "as written: two writes", one: "one write", four: "four writes", nodelay: "client TCP_NODELAY", quickack: "server TCP_QUICKACK" };
  const log = readFileSync(`${DATA}nagle_time.txt`, "utf8").split("\n");
  for (const e of EXPERIMENTS.filter((x) => x.id !== "resent")) {
    const runs = log.filter((l) => l.startsWith(`${LINE[e.id]} `)).map((l) => Number(l.match(/p50\s+(\d+)/)![1]));
    assert.equal(runs.length, 3);
    for (const us of runs) {
      assert.equal(e.found, us < 100 ? "fast" : `${Math.round(us / 1000)} ms`);
      assert.equal(e.shown, us < 100 ? `${(us / 1000).toFixed(2)} ms` : `${Math.round(us / 1000)} ms`);
    }
  }
  const counts = JSON.parse(readFileSync(`${DATA}nagle_counts.json`, "utf8"));
  assert.equal(counts.requests, 200);
  assert.deepEqual(counts.cases.again.retransmissions, [0, 0, 0]);
  for (const c of ["again", "four-writes", "quickack-once"]) for (const n of counts.cases[c].delayed_acks) assert.ok(n >= 195, c);
  for (const c of ["one-write", "nodelay", "quickack", "server-replies-to-each-half", "reply-to-each-half"]) assert.deepEqual(counts.cases[c].delayed_acks, [0, 0, 0], c);
});

test("what is struck doesn't depend on the order, and Ack is never struck", () => {
  const ids = EXPERIMENTS.map((e) => e.id);
  const walk = (left: string[], sofar: Set<string>, run: string[]) => {
    assert.deepEqual([...struck(RIVALS, run)].sort(), [...sofar].sort());
    assert.ok(!sofar.has("ack"));
    for (const id of left) walk(left.filter((x) => x !== id), new Set([...sofar, ...struck(RIVALS, [id])]), [...run, id]);
  };
  walk(ids, new Set(), []);
});

test("the text's counts", () => {
  const w = (id: string, out: string[] = []) => worth(RIVALS.filter((r) => !out.includes(r.id)), id);
  assert.deepEqual(w("again"), [0]);
  assert.deepEqual(w("resent"), [1, 4]);
  assert.deepEqual(w("quickack"), [1, 4]);
  assert.deepEqual(w("four"), [1, 4]);
  assert.deepEqual(w("one"), [2, 3]);
  assert.deepEqual(w("nodelay"), [2, 3]);
  // After one write only Pause and Ack are left, and counting segments has become useless.
  assert.deepEqual([...struck(RIVALS, ["one"])], ["server", "loss", "timer"]);
  assert.deepEqual(w("resent", ["server", "loss", "timer"]), [0]);
  assert.deepEqual([...struck(RIVALS, ["quickack"])], ["server", "pause", "loss", "timer"]);
  // Without Ack on the list, Pause looks proved after one experiment and is struck by the next.
  const four = RIVALS.filter((r) => r.id !== "ack");
  assert.deepEqual([...struck(four, ["one"])], ["server", "loss", "timer"]);
  assert.equal(struck(four, ["one", "nodelay"]).size, 4);
});

test("phrases set what they say, and wrong ones fail", () => {
  assert.deepEqual([...parse("without-ack one").run], ["again", "one"]);
  assert.ok(statusHtml(parse("one nodelay")).includes("Only <b>Ack</b> is left"));
  assert.throws(() => parse("onee"));
  assert.ok(render().includes("All five are left"));
});
