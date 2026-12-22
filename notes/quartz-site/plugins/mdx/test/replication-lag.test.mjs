// Checks the replication lag figure's model against replsim.py
// (content/systems/databases/distributed-data/ch5-replication-experiments), a
// separate Python implementation of the same rules, through
// replication-lag.fixture.json (90 random scenarios, a third with a leader
// crash, each run with no guarantees, all three, and one other combination).
// Then checks the guarantees themselves on random scenarios: with a guarantee
// enforced, the model's anomaly check, written from the definitions, never
// reports that anomaly; and the anomaly check against hand-made histories.
// Finally the presets the note relies on, the reader's edits (placing and
// removing operations, moving the crash), and the rendered figure.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/replication-lag/model.ts");
const r = await load("components/replication-lag/render.ts");
const { mulberry32 } = await load("shared/random.ts");
const fixture = JSON.parse(readFileSync(new URL("./replication-lag.fixture.json", import.meta.url)));

const withLabels = (sc) => ({
  ...sc,
  intro: "",
  labels: Object.fromEntries(sc.partitions.flatMap((p) => p.nodes).map((n) => [n, n])),
});

test("matches the Python reference on every fixture run", () => {
  let runs = 0;
  for (const c of fixture.cases) {
    const sc = withLabels(c.scenario);
    for (const { g, out } of c.runs) {
      const o = m.simulate(sc, g);
      const label = JSON.stringify({ ops: sc.ops, g });
      assert.deepEqual(
        o.entries.map((e) => [e.term, e.lsn, e.commit]),
        out.entries,
        `entries ${label}`,
      );
      assert.deepEqual(
        o.reads.map((x) => [x.idx, x.start, x.end, x.failed, x.value, x.observed.length]),
        out.reads,
        `reads ${label}`,
      );
      const lost = o.anomalies.filter((a) => a.kind === "lost").map((a) => a.entry).sort((a, b) => a - b);
      assert.deepEqual(lost, out.lost, `lost ${label}`);
      runs++;
    }
  }
  assert.equal(runs, 270);
});

/** A random scenario in the same family as the fixture's, from a seeded generator. */
function randomScenario(rand, crash) {
  const int = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const pick = (xs) => xs[Math.floor(rand() * xs.length)];
  const parts =
    crash || rand() < 0.5
      ? [{ id: "p", keys: ["x", "y"], nodes: ["L", "F1", "F2"], lag: { F1: int(1, 30), F2: int(1, 60) } }]
      : [
          { id: "1", keys: ["q"], nodes: ["L1", "F1"], lag: { F1: int(1, 60) } },
          { id: "2", keys: ["a"], nodes: ["L2", "F2"], lag: { F2: int(1, 60) } },
        ];
  const nodesOf = Object.fromEntries(parts.flatMap((p) => p.keys.map((k) => [k, p.nodes])));
  const keys = Object.keys(nodesOf);
  const ops = [];
  for (let i = int(3, 10); i > 0; i--) {
    const key = pick(keys);
    const t = int(0, 90);
    const client = pick(["A", "B", "C"]);
    if (rand() < 0.45) ops.push({ t, client, kind: "w", key, value: int(1, 9) });
    else {
      let node = pick(nodesOf[key]);
      if (crash && node === "L") node = pick(["F1", "F2"]);
      ops.push({ t, client, kind: "r", key, node });
    }
  }
  // In two partitions, often add the question-and-answer chain of the prefix
  // preset at random times, since random operations rarely form one.
  if (parts.length === 2 && rand() < 0.7) {
    const t0 = int(0, 40);
    const [w, rd] = [pick(["A", "B", "C"]), pick(["A", "B", "C"])];
    ops.push({ t: t0, client: "A", kind: "w", key: "q", value: int(1, 9) });
    ops.push({ t: t0 + int(0, 20), client: w, kind: "r", key: "q", node: pick(["L1", "F1"]) });
    ops.push({ t: t0 + int(5, 30), client: w, kind: "w", key: "a", value: int(1, 9) });
    ops.push({ t: t0 + int(10, 50), client: rd, kind: "r", key: "a", node: pick(["L2", "F2"]) });
    ops.push({ t: t0 + int(15, 70), client: rd, kind: "r", key: "q", node: pick(["L1", "F1"]) });
  }
  ops.sort((a, b) => a.t - b.t);
  const sc = { partitions: parts, ops, horizon: 400 };
  if (crash) sc.crash = { node: "L", t: int(5, 80), timeout: int(5, 40) };
  return withLabels(sc);
}

test("an enforced guarantee never shows its anomaly (2,000 random scenarios)", () => {
  const rand = mulberry32(7);
  const seen = { ryw: 0, mr: 0, cp: 0 };
  for (let i = 0; i < 2000; i++) {
    const crash = i % 4 === 0;
    const sc = randomScenario(rand, crash);
    const off = m.simulate(sc, { ryw: false, mr: false, cp: false });
    for (const a of off.anomalies) if (a.kind !== "lost") seen[a.kind]++;
    for (const k of m.KINDS) {
      // Writes lost in failover can sit in another write's causal past, which no
      // token restores; consistent prefix is checked without crashes.
      if (k === "cp" && crash) continue;
      const o = m.simulate(sc, { ryw: k === "ryw", mr: k === "mr", cp: k === "cp" });
      assert.equal(o.anomalies.filter((a) => a.kind === k).length, 0, `${k} ${JSON.stringify(sc.ops)}`);
      // Every read still completes, or fails only because of a lost write.
      for (const x of o.reads) {
        assert.ok(x.end !== null, `read ${x.idx} never answered`);
        if (x.failed) assert.ok(crash, "a read failed without a crash");
      }
    }
  }
  // Without guarantees, each anomaly does occur in the sample.
  for (const k of m.KINDS) assert.ok(seen[k] > 20, `${k} seen ${seen[k]} times`);
});

test("a read returns the newest value of its key in the prefix it observed", () => {
  const rand = mulberry32(11);
  for (let i = 0; i < 500; i++) {
    const sc = randomScenario(rand, i % 3 === 0);
    const o = m.simulate(sc, { ryw: rand() < 0.5, mr: rand() < 0.5, cp: rand() < 0.5 });
    const byId = new Map(o.entries.map((e) => [e.id, e]));
    for (const x of o.reads) {
      if (x.failed) continue;
      const lsns = x.observed.map((id) => byId.get(id).lsn);
      assert.deepEqual(lsns, lsns.map((_, j) => j + 1), "observed set is a log prefix");
      let v = null;
      for (const id of x.observed) if (byId.get(id).key === x.key) v = byId.get(id).value;
      assert.equal(x.value, v);
      assert.ok(x.end >= x.start);
    }
  }
});

test("the anomaly check against hand-made histories", () => {
  // Times double as step numbers: the check orders events by step.
  const E = (id, part, key, value, client, commit, lsn) => ({ id, part, key, value, client, commit, step: commit, lsn, term: 1, deps: {} });
  const R = (idx, client, part, key, start, end, observed) => ({ idx, client, part, key, start, end, startStep: start, endStep: end, observed, failed: false });
  const kinds = (entries, reads) => m.check({ entries, reads }).map((a) => a.kind).sort();
  // A writes, then reads a prefix without its write: read your writes.
  assert.deepEqual(kinds([E(0, "p", "x", 1, "A", 0, 1)], [R(1, "A", "p", "x", 5, 5, [])]), ["ryw"]);
  // Someone else's read of the same prefix is fine.
  assert.deepEqual(kinds([E(0, "p", "x", 1, "A", 0, 1)], [R(1, "B", "p", "x", 5, 5, [])]), []);
  // B sees the write, then a shorter prefix: monotonic reads.
  assert.deepEqual(kinds([E(0, "p", "x", 1, "A", 0, 1)], [R(1, "B", "p", "x", 5, 5, [0]), R(2, "B", "p", "x", 6, 6, [])]), ["mr"]);
  // B reads q, writes a; C sees a, then reads q's partition without q: consistent prefix.
  const qa = [E(0, "1", "q", 1, "A", 0, 1), E(1, "2", "a", 1, "B", 10, 1)];
  assert.deepEqual(kinds(qa, [R(1, "B", "1", "q", 5, 5, [0]), R(2, "C", "2", "a", 20, 20, [1]), R(3, "C", "1", "q", 30, 30, [])]), ["cp"]);
  // In the other order (q first, then a) nothing is violated.
  assert.deepEqual(kinds(qa, [R(1, "B", "1", "q", 5, 5, [0]), R(2, "C", "1", "q", 20, 20, []), R(3, "C", "2", "a", 30, 30, [1])]), []);
});

const ALL = { ryw: true, mr: true, cp: true };
const OFF = { ryw: false, mr: false, cp: false };
const kindsOf = (o) => o.anomalies.map((a) => a.kind).sort();

test("presets show the anomaly the note describes, and the matching guarantee removes it", () => {
  const P = m.PRESETS;
  assert.deepEqual(kindsOf(m.simulate(P.ryw, OFF)), ["ryw"]);
  assert.deepEqual(kindsOf(m.simulate(P.ryw, { ...OFF, mr: true, cp: true })), ["ryw"]);
  assert.deepEqual(kindsOf(m.simulate(P.ryw, { ...OFF, ryw: true })), []);
  assert.deepEqual(kindsOf(m.simulate(P.monotonic, OFF)), ["mr"]);
  assert.deepEqual(kindsOf(m.simulate(P.monotonic, { ...OFF, ryw: true, cp: true })), ["mr"]);
  assert.deepEqual(kindsOf(m.simulate(P.monotonic, { ...OFF, mr: true })), []);
  assert.deepEqual(kindsOf(m.simulate(P.prefix, OFF)), ["cp"]);
  assert.deepEqual(kindsOf(m.simulate(P.prefix, { ...OFF, ryw: true, mr: true })), ["cp"]);
  assert.deepEqual(kindsOf(m.simulate(P.prefix, { ...OFF, cp: true })), []);
  assert.deepEqual(kindsOf(m.simulate(P.failover, OFF)), ["lost", "ryw"]);
  const f = m.simulate(P.failover, ALL);
  assert.deepEqual(kindsOf(f), ["lost"]);
  assert.equal(f.reads[0].failed, true);
  // Waits: A waits 25 ms in ryw, B 15 ms in monotonic, C 5 ms in prefix.
  const wait = (k) => m.simulate(P[k], ALL).reads.map((x) => x.end - x.start);
  assert.deepEqual(wait("ryw"), [0, 25]);
  assert.deepEqual(wait("monotonic"), [0, 15]);
  assert.deepEqual(wait("prefix"), [0, 0, 5]);
});

test("placing and removing operations", () => {
  const base = m.example("ryw");
  // A read by B at follower 1 at 25 ms and at follower 2 at 40 ms, on an empty schedule, is the monotonic example.
  let sc = { ...base, ops: [base.ops[0]] };
  let res = m.addOp(sc, "B", "r", "F2", 40.4);
  sc = res.sc;
  assert.equal(res.idx, 1);
  res = m.addOp(sc, "B", "r", "F1", 25);
  assert.equal(res.idx, 1, "operations stay in time order");
  sc = res.sc;
  assert.deepEqual(sc.ops, m.PRESETS.monotonic.ops);
  assert.deepEqual(kindsOf(m.simulate(sc, OFF)), ["mr"]);
  // A write goes to the partition's key with the next value, whichever lane was clicked.
  const w = m.addOp(sc, "A", "w", "F2", 50).sc.ops.at(-1);
  assert.deepEqual(w, { t: 50, client: "A", kind: "w", key: "x", value: 2 });
  const p = m.addOp(m.example("prefix"), "C", "w", "F2", 5).sc.ops[0];
  assert.deepEqual(p, { t: 5, client: "C", kind: "w", key: "a", value: 2 });
  // Times are clamped to the axis and rounded.
  assert.equal(m.addOp(sc, "A", "r", "L", 1e9).sc.ops.at(-1).t, base.horizon - m.END_MARGIN);
  assert.equal(m.addOp(sc, "A", "r", "L", -4).sc.ops[0].t, 1);
  assert.equal(m.addOp(sc, "A", "r", "nowhere", 10), null);
  // Removal, and the cap on operations.
  assert.deepEqual(m.removeOp(sc, 1).ops, [sc.ops[0], sc.ops[2]]);
  assert.equal(m.removeOp(sc, 9), sc);
  let full = sc;
  while (full.ops.length < m.MAX_OPS) full = m.addOp(full, "A", "r", "F1", 50).sc;
  assert.equal(m.addOp(full, "A", "r", "F1", 50), null);
  // The crash moves within its range; elsewhere there is no crash to move.
  const f = m.example("failover");
  const [lo, hi] = m.crashRange(f);
  assert.equal(m.moveCrash(f, 0).crash.t, lo);
  assert.equal(m.moveCrash(f, 999).crash.t, hi);
  assert.equal(m.moveCrash(base, 30), base);
  // Over the whole crash range, failover and catch-up finish on the axis.
  for (let t = lo; t <= hi; t++) {
    const o = m.simulate(m.moveCrash(f, t), ALL);
    assert.ok(o.learned.every((l) => l.t <= f.horizon), `crash at ${t}`);
  }
  // Encoding round-trips through the data attribute, and junk is dropped.
  for (const k of Object.keys(m.PRESETS)) {
    const sc2 = m.example(k);
    assert.deepEqual(m.decodeOps(m.example(k), m.encodeOps(sc2)), sc2);
  }
  assert.deepEqual(m.decodeOps(base, "10 A w x 1;5 B r x F9;7 B r q F1;3 A r x F1").ops, [
    { t: 3, client: "A", kind: "r", key: "x", node: "F1" },
    { t: 10, client: "A", kind: "w", key: "x", value: 1 },
  ]);
});

test("random edits keep every enforced guarantee, and the table classifies every read", () => {
  const rand = mulberry32(5);
  const pick = (xs) => xs[Math.floor(rand() * xs.length)];
  for (let i = 0; i < 400; i++) {
    const fig = pick(Object.keys(m.FIGURES));
    const spec = m.FIGURES[fig];
    let sc = m.example(pick(spec.examples));
    const nodes = sc.partitions.flatMap((p) => p.nodes);
    for (let k = 0; k < 12; k++) {
      const roll = rand();
      if (roll < 0.2 && sc.ops.length) sc = m.removeOp(sc, Math.floor(rand() * sc.ops.length));
      else if (roll < 0.3 && sc.crash) sc = m.moveCrash(sc, rand() * 100);
      else sc = m.addOp(sc, pick(spec.clients), rand() < 0.4 ? "w" : "r", pick(nodes), rand() * 100)?.sc ?? sc;
    }
    for (const kind of m.KINDS) {
      if (kind === "cp" && sc.crash) continue;
      const o = m.simulate(sc, { ryw: kind === "ryw", mr: kind === "mr", cp: kind === "cp" });
      assert.equal(o.anomalies.filter((a) => a.kind === kind).length, 0, `${fig} ${kind} ${m.encodeOps(sc)}`);
    }
    const o = m.simulate(sc, ALL);
    for (const x of o.reads) {
      const v = m.verdict(o, x).kind;
      assert.ok(["anomaly", "failed", "stale", "fresh", "pending"].includes(v));
      assert.equal(v === "pending", x.end === null);
      assert.ok(m.explainOp(o, x.idx).length > 0);
    }
    const html = r.chart(o, r.W, "t", { live: true, selected: m.focusOp(o) });
    assert.doesNotMatch(html, /NaN|undefined/);
    assert.equal((html.match(/data-op="/g) || []).length, o.reads.length + o.entries.length);
  }
});

test("the figure: one diagram with a lane per replica, disabled controls, and a row per read", () => {
  for (const preset of ["ryw", "monotonic", "prefix", "failover", "bogus"]) {
    const html = r.render({ preset });
    const { figure, example } = m.figureOf(preset);
    const sc = m.example(example);
    const o = m.simulate(sc, OFF);
    assert.match(html, new RegExp(`<figure class="rlag" data-figure="${figure}"`));
    assert.doesNotMatch(html, /NaN|undefined/);
    assert.doesNotMatch(html, /name="(next|prev|first)"/);
    for (const c of html.match(/<input[^>]*>/g)) assert.match(c, /disabled/);
    for (const b of html.match(/<button[^>]*>/g)) assert.match(b, /disabled/);
    // Lanes and marks are not focusable until the script runs.
    // Two drawings, page and phone width, each with a lane per replica.
    assert.equal((html.match(/class="rlag-hit"/g) || []).length, 2 * sc.partitions.flatMap((p) => p.nodes).length);
    assert.match(html, /<div class="rlag-pw"><svg viewBox="0 0 600 /);
    assert.match(html, /<div class="rlag-pn"><svg viewBox="0 0 340 /);
    assert.doesNotMatch(html, /tabindex="0"/);
    assert.equal((html.match(/name="show"/g) || []).length, o.reads.length);
    assert.equal((html.match(/name="action"/g) || []).length, m.FIGURES[figure].actions.length);
    for (const w of [r.W, r.W_NARROW]) {
      const svg = r.chart(o, w, "t");
      // Value labels come after every line, so no line is drawn across one (the cursor's comes last).
      const firstLabel = svg.indexOf('class="rlag-val');
      const cursor = svg.indexOf('class="rlag-cursor"');
      if (firstLabel >= 0) assert.ok(svg.slice(0, cursor).lastIndexOf("<line") < firstLabel, `${preset}: a line over a label`);
      assert.match(svg, new RegExp(`viewBox="0 0 ${w} ${r.height(sc)}"`));
      // The pointer's inverse of the time axis.
      const g = r.geometry(sc, w);
      for (const t of [0, 17, sc.horizon]) assert.ok(Math.abs(g.t(g.x(t)) - t) < 1e-9);
    }
  }
  // The opening example explains its anomaly, and the table marks it.
  const html = r.render({ preset: "ryw" });
  assert.match(html, /This violates read your writes/);
  assert.match(html, /<tr data-v="anomaly" class="rlag-row-sel">/);
  assert.match(r.render({ preset: "failover" }), /lost in failover/);
  // Two figures on a page keep their own radio groups and marker ids.
  assert.match(html, /<form class="rlag-controls" autocomplete="off">/);
  assert.match(r.render({ preset: "prefix" }), /id="rlag-prefix-arrow"/);
});
