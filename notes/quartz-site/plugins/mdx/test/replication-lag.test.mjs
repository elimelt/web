// Checks the replication lag figure's model against replsim.py
// (content/systems/databases/distributed-data/ch5-replication-experiments), a
// separate Python implementation of the same rules, through
// replication-lag.fixture.json (90 random scenarios, a third with a leader
// crash, each run with no guarantees, all three, and one other combination).
// Then checks the guarantees themselves on random scenarios: with a guarantee
// enforced, the model's anomaly check, written from the definitions, never
// reports that anomaly; and the anomaly check against hand-made histories.
// Finally the presets the note relies on, and the rendered figure.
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

test("the figure renders every step of every preset at both widths without moving", () => {
  for (const key of Object.keys(m.PRESETS)) {
    const html = r.render({ preset: key });
    assert.match(html, /<figure class="rlag"/);
    assert.match(html, /disabled/);
    assert.equal((html.match(/rlag-sizer/g) || []).length, 4);
    for (let b = 0; b < 8; b++) {
      const g = { ryw: !!(b & 1), mr: !!(b & 2), cp: !!(b & 4) };
      const o = m.simulate(m.PRESETS[key], g);
      assert.equal(o.steps[0].t, 0);
      for (let s = 0; s < o.steps.length; s++) {
        assert.ok(o.steps[s].t >= o.steps[Math.max(0, s - 1)].t, "steps in time order");
        assert.ok(o.steps[s].text.length <= 230, `step text too long: ${o.steps[s].text}`);
        // Everything happens inside the axis, so x() never clamps.
        assert.ok(o.steps[s].t <= m.PRESETS[key].horizon, `${key} step ${s} past the axis`);
        for (const w of [r.W, r.W_NARROW]) {
          const svg = r.chart(o, s, w, "t");
          assert.ok(!svg.includes("NaN") && !svg.includes("undefined"), `${key} step ${s}`);
          // Value labels come after every line, so no line is drawn across one.
          const firstLabel = svg.indexOf('class="rlag-val');
          if (firstLabel >= 0) assert.ok(svg.lastIndexOf("<line") < firstLabel, `${key} step ${s}: a line over a label`);
          assert.match(svg, new RegExp(`viewBox="0 0 ${w} ${r.height(m.PRESETS[key])}"`));
        }
        assert.equal((r.chips(o, s).match(/<li/g) || []).length, key === "failover" ? 4 : 3);
      }
      for (const e of o.entries) for (const at of Object.values(e.applied)) assert.ok(at === null || at <= m.PRESETS[key].horizon);
      // The text box reserves the longest explanation of any step and guarantees.
      const longest = Math.max(...o.steps.map((x) => x.text.length));
      assert.ok(r.longestTexts(m.PRESETS[key])[0].length >= longest);
      // Changing the guarantees keeps the same moment.
      const other = m.simulate(m.PRESETS[key], ALL);
      for (let s = 0; s < o.steps.length; s++) {
        const k = m.sameMoment(o, s, other);
        assert.ok(k >= 0 && k < other.steps.length);
        if (s > 0 && s < o.steps.length - 1) assert.ok(other.steps[k].t <= o.steps[s].t);
      }
    }
  }
});

test("the controls form opts out of restored form state", () => {
  // A browser that restores ticked boxes on Back would otherwise show a
  // guarantee on while the first simulation ran with it off.
  const html = r.render({ preset: Object.keys(fixture)[0] ?? undefined });
  assert.match(html, /<form class="rlag-controls" autocomplete="off">/);
});
