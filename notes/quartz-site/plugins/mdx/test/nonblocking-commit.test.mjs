// Checks the non-blocking commit figure's model against the properties its
// sources prove, over every failure point the model can express for two to
// four participants:
//   - 2PC and Paxos Commit never let two processes decide differently, under
//     any crash or any partition (BHG section 7.4; Gray and Lamport 2006).
//   - 3PC never blocks a live participant and never disagrees when hosts
//     only crash and timeouts are accurate (BHG Theorem 7.4, after Skeen
//     1981), and does disagree under some partition (BHG section 7.5).
//   - Paxos Commit never blocks a live participant while at most F acceptor
//     hosts are down (Gray and Lamport, section 4).
//   - 2PC with cooperative termination blocks after a coordinator crash
//     exactly when every participant has voted yes and none has heard the
//     decision: a closed form over the crash points.
//   - Failure-free message and forced-write counts match closed forms.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/nonblocking-commit/model.ts");
const r = await load("components/nonblocking-commit/render.ts");

const parts = (n) => Array.from({ length: n }, (_, i) => `P${i + 1}`);
const hosts = (proto, n) => (proto === "paxos" ? ["C", ...parts(n), "A2", "A3"] : ["C", ...parts(n)]);
const senders = (proto, n) => (proto === "paxos" ? ["C", ...parts(n), "A1", "A2", "A3"] : ["C", ...parts(n)]);
const acceptorHostsDown = (crashed) => crashed.filter((h) => h === "C" || h.startsWith("A")).length;

/** Every fault the tests try: one or two crashed hosts, or any partition, fired after any node's k-th send. */
function* schedules(proto, n) {
  const base = m.simulate(proto, { n });
  const hs = hosts(proto, n);
  for (const node of senders(proto, n)) {
    const K = (base.sends[node] ?? []).length;
    for (let k = 0; k <= K; k++) {
      for (const h of hs) yield { kind: "crash", crashed: [h], fault: { node, after: k, crash: [h] } };
      for (let i = 0; i < hs.length; i++)
        for (let j = i + 1; j < hs.length; j++) yield { kind: "crash", crashed: [hs[i], hs[j]], fault: { node, after: k, crash: [hs[i], hs[j]] } };
      for (let mask = 1; mask < (1 << hs.length) - 1; mask += 2) {
        const side = hs.filter((_, i) => (mask >> i) & 1);
        yield { kind: "partition", side, fault: { node, after: k, side } };
      }
    }
  }
}

for (const n of [2, 3, 4]) {
  test(`exhaustive failure points, n = ${n}`, () => {
    let runs = 0;
    let threePcViolations = 0;
    for (const proto of m.PROTOS) {
      for (const sch of schedules(proto, n)) {
        const res = m.simulate(proto, { n, faults: [sch.fault] });
        runs++;
        assert.ok(res.rounds < 399, `${proto} did not quiesce: ${JSON.stringify(sch.fault)}`);
        const tag = `${proto} ${JSON.stringify(sch.fault)}`;
        if (proto !== "3pc" || sch.kind === "crash") assert.notEqual(res.verdict, "violation", tag);
        if (proto === "3pc" && sch.kind === "crash") assert.notEqual(res.verdict, "blocked", tag);
        if (proto === "paxos" && sch.kind === "crash" && acceptorHostsDown(sch.crashed) <= 1) assert.notEqual(res.verdict, "blocked", tag);
        if (proto === "3pc" && res.verdict === "violation") threePcViolations++;
        if (proto === "paxos" && sch.kind === "partition") {
          // A side holding a majority of acceptors and a leader decides.
          for (const side of [sch.side, hosts(proto, n).filter((h) => !sch.side.includes(h))]) {
            const acc = side.filter((h) => h === "C" || h.startsWith("A")).length;
            if (acc >= 2 && side.includes("A2"))
              for (const p of res.parts) if (side.includes(p.id)) assert.ok(p.decision, `${tag}: ${p.id} undecided`);
          }
        }
      }
    }
    assert.ok(runs > 500);
    assert.ok(threePcViolations > 0, "3PC should disagree under some partition");
  });
}

test("random message delays keep the properties (crash failures)", () => {
  for (const n of [2, 3])
    for (let seed = 1; seed <= 10; seed++)
      for (const proto of m.PROTOS)
        for (const sch of schedules(proto, n)) {
          if (sch.kind !== "crash" || sch.crashed.length > 1) continue;
          const res = m.simulate(proto, { n, faults: [sch.fault], maxDelay: 3, seed });
          const tag = `${proto} seed ${seed} ${JSON.stringify(sch.fault)}`;
          assert.notEqual(res.verdict, "violation", tag);
          if (proto !== "2pc") assert.notEqual(res.verdict, "blocked", tag);
        }
});

test("2PC blocks after a coordinator crash exactly when all voted yes and none heard the decision", () => {
  for (const n of [2, 3, 4]) {
    const base = m.simulate("2pc", { n });
    for (const node of senders("2pc", n)) {
      const K = base.sends[node].length;
      for (let k = 0; k <= K; k++) {
        const res = m.simulate("2pc", { n, faults: [{ node, after: k, crash: ["C"] }] });
        // C's sends: n PREPAREs then n COMMITs; each participant sends one YES.
        const expected = node === "C" ? k === n : k === 1;
        assert.equal(res.verdict === "blocked", expected, `${node} after ${k}`);
        if (res.verdict === "blocked") assert.deepEqual(res.blocked, parts(n));
      }
    }
  }
});

test("failure-free runs commit with the closed-form message and forced-write counts", () => {
  for (const n of [1, 2, 3, 5])
    for (const f of [1, 2]) {
      const two = m.simulate("2pc", { n, f });
      const three = m.simulate("3pc", { n, f });
      const pax = m.simulate("paxos", { n, f });
      for (const res of [two, three, pax]) assert.equal(res.verdict, "commit");
      assert.equal(two.messages, 3 * n); // PREPARE, YES, COMMIT (no ACKs)
      assert.equal(three.messages, 5 * n); // BHG: "up to 5n messages"
      // PREPARE, 2a to F + 1 acceptors, 2b from F of them (A1 shares C's host), decision.
      assert.equal(pax.messages, n * (2 * f + 3));
      assert.equal(two.forced, 2 * n + 1);
      assert.equal(three.forced, 2 * n + 1); // BHG: 3PC logs the same records as 2PC
      assert.equal(pax.forced, n * (f + 3));
      assert.equal(two.rounds, 3);
      assert.equal(three.rounds, 5);
      assert.equal(pax.rounds, 4);
    }
});

test("one no vote aborts everyone, with or without a crash", () => {
  for (const proto of m.PROTOS)
    for (const n of [2, 3])
      for (let no = 1; no <= n; no++) {
        assert.equal(m.simulate(proto, { n, voteNo: [no] }).verdict, "abort");
        for (let k = 0; k <= 2 * n; k++) {
          const res = m.simulate(proto, { n, voteNo: [no], faults: [m.faultFor("crash", k)] });
          assert.ok(!Object.values(res.decisions).includes("commit"), `${proto} committed with a no vote`);
        }
      }
});

test("the figure's strips show the textbook cases", () => {
  const v = (proto, kind) => m.strip(proto, kind).map((c) => c.result.verdict);
  assert.deepEqual(v("2pc", "crash"), ["abort", "abort", "abort", "blocked", "commit", "commit", "commit"]);
  assert.ok(!v("3pc", "crash").some((x) => x === "blocked" || x === "violation"));
  assert.ok(!v("paxos", "crash").some((x) => x === "blocked" || x === "violation"));
  assert.ok(v("3pc", "partition").includes("violation"));
  assert.ok(!v("2pc", "partition").includes("violation"));
  assert.ok(!v("paxos", "partition").includes("violation"));
  assert.equal(m.failurePoints("3pc").length, 9);
});

test("render: two copies, every row, no stray values", () => {
  const a = r.render({ failure: "crash" });
  const b = r.render({ failure: "partition" });
  for (const html of [a, b]) {
    assert.equal((html.match(/class="nbc-row"/g) ?? []).length, 3);
    assert.ok(!/NaN|undefined|null/.test(html));
    assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, 3);
  }
  assert.match(a, /P1, P2 and P3 are blocked/);
  assert.match(b, /Agreement is violated: P1 commits, P2 and P3 abort/);
  assert.equal(r.failureKind("nonsense"), "crash");
});
