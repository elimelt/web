// Checks the GFS write figure against independent references: the closed
// forms for pipelined and star pushes; the medians measured with
// content/systems/distributed-systems/case-studies/gfs-experiments/push.py
// (real TCP between four processes, links paced to 100 Mbps); a brute-force
// region classifier that compares the replicas one MiB at a time; and the
// outcomes the GFS paper gives for each scenario (sections 3.1 to 3.3).
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";
const { mulberry32 } = await load("shared/random.ts");

const m = await load("components/gfs-write/model.ts");
const r = await load("components/gfs-write/render.ts");

const T = 100e6 / 8;

test("chain push matches B/T + (R - 1)s/T + RL when B is a multiple of s", () => {
  const rnd = mulberry32(2003);
  for (let i = 0; i < 300; i++) {
    const piece = 1024 * (1 + Math.floor(rnd() * 256));
    const bytes = piece * (1 + Math.floor(rnd() * 64));
    const replicas = 1 + Math.floor(rnd() * 6);
    const latencyS = rnd() * 0.002;
    const got = m.pushTime({ bytes, replicas, pieceBytes: piece, rateBps: T, latencyS, topology: "chain" });
    const want = bytes / T + ((replicas - 1) * piece) / T + replicas * latencyS;
    assert.ok(Math.abs(got - want) < 1e-9, `${bytes} ${piece} ${replicas}: ${got} vs ${want}`);
    assert.ok(Math.abs(m.chainFormula(bytes, replicas, piece, T, latencyS) - want) < 1e-12);
  }
});

test("star push is R*B/T + L, and store-and-forward chain equals it", () => {
  for (const R of [1, 2, 3, 5]) {
    const bytes = 10 * m.MiB;
    const star = m.pushTime({ bytes, replicas: R, pieceBytes: 65536, rateBps: T, latencyS: 0.0001, topology: "star" });
    assert.ok(Math.abs(star - ((R * bytes) / T + 0.0001)) < 1e-9);
    const sf = m.pushTime({ bytes, replicas: R, pieceBytes: bytes, rateBps: T, latencyS: 0, topology: "chain" });
    assert.ok(Math.abs(sf - (R * bytes) / T) < 1e-9);
  }
});

test("the paper's example: 1 MB to three replicas in about 80 ms", () => {
  const t = m.pushTime({ bytes: 1e6, replicas: 3, pieceBytes: 1024, rateBps: T, latencyS: 0, topology: "chain" });
  assert.ok(t > 0.08 && t < 0.0802, String(t));
});

// Medians in ms of 30 pushes of 1,000,000 bytes each, from summary.txt.
// The model with the emulated latency only (no loopback or Python overhead)
// must sit below each median and within 2.5 ms of it.
const MEASURED = [
  ["chain", 1024, 3, 0, 81.51],
  ["chain", 4096, 3, 0, 81.47],
  ["chain", 16384, 3, 0, 83.45],
  ["chain", 65536, 3, 0, 91.14],
  ["chain", 262144, 3, 0, 122.82],
  ["chain", 1000000, 3, 0, 242.15],
  ["star", 65536, 3, 0, 240.13],
  ["chain", 65536, 3, 0.5, 92.75],
  ["chain", 65536, 3, 1.0, 94.27],
  ["chain", 65536, 1, 0, 80.12],
  ["chain", 65536, 2, 0, 85.63],
  ["chain", 65536, 4, 0, 96.47],
  ["chain", 65536, 5, 0, 102.0],
];

test("the model agrees with the measured TCP pushes", () => {
  for (const [topology, piece, replicas, L, median] of MEASURED) {
    const t = 1000 * m.pushTime({ bytes: 1e6, replicas, pieceBytes: piece, rateBps: T, latencyS: L / 1000, topology });
    assert.ok(t <= median && median - t < 2.5, `${topology} ${piece} R=${replicas} L=${L}: model ${t.toFixed(2)}, measured ${median}`);
  }
});

/** Brute force: label every MiB of every replica and classify each MiB by equality. */
function cells(rep) {
  const top = Math.max(0, ...rep.segs.map((s) => s.start + s.len));
  const out = [];
  for (let x = 0; x < top; x++) {
    const s = rep.segs.find((g) => g.start <= x && x < g.start + g.len);
    out.push(!s ? "hole" : s.kind === "rec" ? `${s.rec}@${s.start}+${s.len}` : s.kind === "pad" ? "pad" : `junk${Math.random()}`);
  }
  return out;
}

function brute(reps) {
  const cs = reps.map(cells);
  const top = Math.max(...cs.map((c) => c.length));
  const out = [];
  for (let x = 0; x < top; x++) {
    const v = cs.map((c) => c[x]);
    const same = v.every((y) => y === v[0]) && v[0] !== undefined && v[0] !== "hole";
    out.push(!same ? "inconsistent" : v[0] === "pad" ? "padding" : `defined:${v[0].split("@")[0]}`);
  }
  return out;
}

function expand(regs) {
  const out = [];
  for (const g of regs) for (let x = g.start; x < g.end; x++) out.push(g.state === "defined" ? `defined:${g.rec}` : g.state);
  return out;
}

test("regions agree with a brute-force classifier on every step and on random layouts", () => {
  for (const sc of m.SCENARIOS)
    for (const s of m.steps(sc)) {
      const reps = m.CHAIN.map((id) => s.replicas[id]);
      assert.deepEqual(expand(m.regions(reps)), brute(reps), `${sc}: ${s.title}`);
    }
  const rnd = mulberry32(64);
  for (let i = 0; i < 500; i++) {
    const reps = [0, 1, 2].map(() => ({ version: 1, buffer: [], error: false, segs: [] }));
    let off = 0;
    while (off < 60) {
      const len = 1 + Math.floor(rnd() * 8);
      const rec = `r${Math.floor(rnd() * 4)}`;
      const pick = rnd();
      for (const rep of reps) {
        const k = rnd();
        if (pick < 0.15) rep.segs.push({ start: off, len, kind: "pad" });
        else if (k < 0.2) rep.segs.push({ start: off, len, kind: "junk" });
        else if (k < 0.25) continue;
        else rep.segs.push({ start: off, len, kind: "rec", rec });
      }
      off += len;
    }
    assert.deepEqual(expand(m.regions(reps)), brute(reps));
  }
});

const last = (sc) => {
  const all = m.steps(sc);
  return all[all.length - 1];
};
const recs = (rep) => rep.segs.filter((s) => s.kind === "rec").map((s) => `${s.rec}@${s.start}`);

test("all replicas succeed: one copy of r2 at 12 MiB everywhere, region defined", () => {
  const s = last("ok");
  for (const id of m.CHAIN) assert.deepEqual(recs(s.replicas[id]), ["r1@0", "r2@12"]);
  assert.deepEqual(
    m.regions(m.CHAIN.map((id) => s.replicas[id])).map((g) => [g.start, g.end, g.state]),
    [
      [0, 12, "defined"],
      [12, 22, "defined"],
    ],
  );
});

test("secondary B fails: duplicates on P and A, inconsistent range on B, records read at least once", () => {
  const s = last("fail");
  assert.deepEqual(recs(s.replicas.P), ["r1@0", "r2@12", "r2@22"]);
  assert.deepEqual(recs(s.replicas.A), ["r1@0", "r2@12", "r2@22"]);
  assert.deepEqual(recs(s.replicas.B), ["r1@0", "r2@22"]);
  assert.deepEqual(m.duplicates(s.replicas.P), ["r2"]);
  assert.deepEqual(
    m.regions(m.CHAIN.map((id) => s.replicas[id])).map((g) => [g.start, g.end, g.state]),
    [
      [0, 12, "defined"],
      [12, 22, "inconsistent"],
      [22, 32, "defined"],
    ],
  );
  for (const id of m.CHAIN) assert.deepEqual(m.readerView(s.replicas[id]), ["r1", "r2"]);
  // The client retried steps 3 to 7 without going back to the master.
  const titles = m.steps("fail").map((x) => x.title);
  assert.equal(titles.filter((t) => t.startsWith("1.")).length, 1);
  assert.equal(titles.filter((t) => t.startsWith("3.")).length, 2);
});

test("chunk full: padding to 64 MiB on every replica and no copy of r5", () => {
  const s = last("full");
  const regs = m.regions(m.CHAIN.map((id) => s.replicas[id]));
  assert.deepEqual(regs[regs.length - 1], { start: 58, end: 64, state: "padding" });
  for (const id of m.CHAIN) assert.ok(!recs(s.replicas[id]).some((x) => x.startsWith("r5")));
});

test("leases and versions: one primary, version raised once, start at step 0 with nothing sent", () => {
  for (const sc of m.SCENARIOS) {
    const all = m.steps(sc);
    assert.equal(all[0].msgs.length, 0);
    assert.equal(all[0].lease, null);
    for (const s of all) {
      if (s.lease) for (const id of m.CHAIN) assert.equal(s.replicas[id].version, s.masterVersion);
      assert.ok(s.lease === null || s.lease === "P");
    }
    assert.equal(all[all.length - 1].masterVersion, 8);
    // Every write request reaches P only after a data push in an earlier step.
    let pushed = false;
    for (const s of all) {
      if (s.msgs.some((x) => x.kind === "data")) pushed = true;
      if (s.msgs.some((x) => x.from === "C" && x.to === "P")) assert.ok(pushed);
    }
  }
});

test("render path: one sequence row per step that sends, every message drawn at both widths", () => {
  const html = r.render({ preset: "path" });
  const norm = (h) => h.replace(/gw-\d+([wn])-/g, "gw-$1-");
  assert.equal(norm(r.render({ preset: "ok" })), norm(html), "the old preset name maps to path");
  const rows = r.seqRows(m.steps("ok"));
  assert.deepEqual(
    rows.map((s) => s.title),
    ["1. Ask the master", "Grant a lease", "2. Reply to the client", "3. Push the data", "4. Write request", "5. Forward the mutation", "6. Secondaries reply", "7. Reply to the client"],
  );
  const nmsg = rows.reduce((n, s) => n + s.msgs.length, 0);
  for (const cls of ["gw-wide", "gw-narrow"]) {
    const svg = html.match(new RegExp(`<svg class="gw-svg gw-seq ${cls}".*?</svg>`))[0];
    assert.equal((svg.match(/<line class="gw-msg /g) ?? []).length, nmsg, cls);
    assert.equal((svg.match(/class="gw-rowlabel"/g) ?? []).length, rows.length, cls);
    assert.ok(!/NaN|undefined/.test(svg));
    // every arrow lies on its row and points the right way
    const lanes = [...svg.matchAll(/<line class="gw-life" x1="([\d.]+)"/g)].map((x) => +x[1]);
    assert.equal(lanes.length, r.LANES.length);
    const arrows = [...svg.matchAll(/<line class="gw-msg [^"]+" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)].map((x) => x.slice(1).map(Number));
    const msgs = rows.flatMap((s) => s.msgs);
    arrows.forEach(([x1, y1, x2, y2], i) => {
      assert.equal(y1, y2);
      const from = lanes[r.LANES.indexOf(msgs[i].from)];
      const to = lanes[r.LANES.indexOf(msgs[i].to)];
      assert.ok(Math.abs(x1 - from) < 5 && Math.abs(x2 - to) < 6, `${msgs[i].from} to ${msgs[i].to}`);
      if (i > 0) assert.ok(y1 >= arrows[i - 1][1], "time runs downward");
    });
  }
  // the push times printed are the model's
  const p = m.steps("ok").find((s) => s.push).push;
  assert.match(html, new RegExp(`<b>${Math.round(p.chain * 1000)} ms</b> with 64 KiB pieces`));
  assert.match(html, new RegExp(`${Math.round(p.star * 1000)} ms if the client sends`));
  // two copies on a page get distinct marker ids, and no controls
  const ids = (h) => [...h.matchAll(/marker id="([^"]+)"/g)].map((x) => x[1]);
  const again = r.render({ preset: "path" });
  assert.equal(new Set([...ids(html), ...ids(again)]).size, ids(html).length * 2);
  assert.doesNotMatch(html, /<(button|input|select)\b/);
});

test("render append: four panels whose state rows are the model's regions", () => {
  const html = r.render({ preset: "append" });
  assert.equal(html, r.render({ preset: "fail" }));
  const panels = html.match(/<div class="gw-panel">.*?<\/div>/g);
  const ms = r.moments();
  assert.equal(panels.length, 4);
  assert.equal(ms.length, 4);
  ms.forEach((mo, i) => {
    const regs = m.regions(m.CHAIN.map((id) => mo.step.replicas[id]));
    const drawn = [...panels[i].matchAll(/class="gw-seg gw-st-([a-z]+)"/g)].map((x) => x[1]);
    assert.deepEqual(drawn, regs.map((g) => g.state), mo.title);
    const segs = m.CHAIN.reduce((n, id) => n + mo.step.replicas[id].segs.length, 0);
    assert.equal((panels[i].match(/class="gw-seg gw-(rec|pad|junk)"/g) ?? []).length, segs, mo.title);
    assert.ok(!/NaN|undefined/.test(panels[i]));
  });
  assert.deepEqual(m.regions(m.CHAIN.map((id) => ms[1].step.replicas[id])).map((g) => g.state), ["defined", "inconsistent"]);
  assert.match(ms[2].note, /A and P hold r2 twice\. A reader that drops duplicate record ids gets r1, r2 from any replica\./);
  assert.match(ms[3].note, /Records fill 58 MiB; 10 MiB more for r5 would pass 64 MiB/);
  assert.doesNotMatch(html, /<(button|input|select)\b/);
});

import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

test("labels fit: row titles stop before the first lifeline, and nothing collides or leaves the viewBox", () => {
  const rows = r.seqRows(m.steps("ok"));
  for (const g of [r.SEQ_WIDE, r.SEQ_NARROW]) {
    const svg = r.sequence(rows, g, "t");
    const boxes = texts(svg, { "*": 11, "gw-name": 12 });
    assert.deepEqual(overflow(boxes, viewBox(svg)), []);
    assert.deepEqual(overlaps(boxes, 2), []);
    for (const b of texts(svg, { "gw-rowlabel": 11 })) assert.ok(b.x2 < g.x0 - 4, `${b.label} reaches the first lifeline`);
  }
  for (const mo of r.moments()) {
    const svg = r.strips(mo.step.replicas, "t");
    const boxes = texts(svg, { "*": 10.5, "gw-rowlabel": 11, "gw-tick": 11 });
    assert.deepEqual(overflow(boxes, viewBox(svg)), [], mo.title);
    assert.deepEqual(overlaps(boxes, 1), [], mo.title);
  }
});
