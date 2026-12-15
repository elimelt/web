// Checks the FSDP2 replay against the raw traces written by
// content/ml/training-systems/distributed/zero-and-fsdp/fsdp_trace.py (all
// four ranks, not the trimmed replay.json the figure ships), against the
// closed-form peaks, and against results.json from summarize.py.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/training-systems/distributed/zero-and-fsdp");
const raw = (r, p) => JSON.parse(readFileSync(path.join(dir, `runs/trace-reshard-${r}-prefetch-${p}.json`), "utf8"));
const results = JSON.parse(readFileSync(path.join(dir, "results.json"), "utf8"));
const model = await load("components/fsdp-replay/model.ts");
const view = await load("components/fsdp-replay/render.ts");

const CONFIGS = model.RESHARD.flatMap((r) => model.PREFETCH.map((p) => [r, p]));
const held = (e) => e.mem.unsharded + e.mem.ag_buf;

test("the figure's events are rank 0's recorded events, and every rank recorded the same sequence and memory", () => {
  for (const [r, p] of CONFIGS) {
    const run = raw(r, p);
    assert.equal(run.ranks.length, 4);
    const ev = model.events(r, p);
    const r0 = run.ranks[0].events;
    assert.equal(ev.length, r0.length, `${r}-${p}`);
    r0.forEach((e, i) => {
      const [kind, unit, by, un, ag, sent] = ev[i];
      assert.equal(kind, e.kind);
      assert.equal(unit, e.unit);
      assert.equal(by, kind === "ag_start" ? (e.prefetch_by ?? "") : "");
      assert.equal(un, e.mem.unsharded);
      assert.equal(ag, e.mem.ag_buf);
      assert.equal(sent, e.sent ?? 0);
    });
    for (const rank of run.ranks.slice(1)) {
      assert.deepEqual(rank.events.map((e) => `${e.kind}:${e.unit}`), r0.map((e) => `${e.kind}:${e.unit}`), `${r}-${p} rank ${rank.rank}`);
      assert.deepEqual(rank.events.map(held), r0.map(held), `${r}-${p} rank ${rank.rank}`);
    }
    // a unit's unsharded bytes are its padded shards gathered from 4 ranks, 4 bytes per fp32 element
    for (const [name, u] of Object.entries(run.ranks[0].units))
      assert.equal(model.TRACE.units[name], u.params.reduce((a, q) => a + q.padded_sharded_numel, 0) * 4 * 4, name);
  }
});

test("buffers attributed oldest-first reproduce the recorded totals, and the unsharded units match the trace", () => {
  for (const [r, p] of CONFIGS) {
    const snaps = model.replay(model.events(r, p)); // throws on any mismatch
    const r0 = raw(r, p).ranks[0].events;
    snaps.forEach((s, i) => {
      assert.equal(s.buffers.reduce((a, b) => a + b.bytes, 0), r0[i].mem.ag_buf);
      const un = s.units.filter((u) => u.unsharded).map((u) => u.unit).sort();
      assert.deepEqual(un, [...r0[i].mem.gathered].sort(), `${r}-${p} event ${i}`);
    });
    // FSDP's forward copy-in overlap keeps at most two flat buffers alive in this trace.
    const most = Math.max(...snaps.map((s) => s.buffers.length));
    assert.ok(most <= (p === "explicit" ? 3 : 2), `${r}-${p}: ${most} buffers`);
  }
});

test("each configuration's peak equals the closed form and results.json", () => {
  const Ur = model.TRACE.units.root;
  const Ub = model.TRACE.units["blocks.0"];
  const L = model.blockCount();
  assert.equal(L, 4);
  // independent of the formulas: the peaks from the raw trace
  const expected = { "true-off": Ur + 2 * Ub, "true-default": Ur + 2 * Ub, "true-explicit": Ur + 3 * Ub, "false-off": Ur + 5 * Ub, "false-default": Ur + 5 * Ub, "false-explicit": Ur + 5 * Ub };
  for (const [r, p] of CONFIGS) {
    const snaps = model.replay(model.events(r, p));
    const peak = model.peakOf(snaps).held;
    const rawPeak = Math.max(...raw(r, p).ranks[0].events.map(held));
    const res = results.configs[`reshard=${r},prefetch=${p}`];
    assert.equal(peak, rawPeak);
    assert.equal(peak, expected[`${r}-${p}`]);
    assert.equal(peak, model.peakFormula(r, p, Ur, Ub, L));
    assert.equal(peak, res.peak_held_bytes);
    assert.equal(peak, res.peak_formula_bytes);
    assert.equal(snaps.filter((s) => s.kind === "ag_start").length, res.all_gathers);
    assert.equal(snaps.filter((s) => s.kind === "rs_start").length, res.reduce_scatters);
  }
  // the formulas on other sizes: with a large root the 2 U_root + U_block term takes over
  assert.equal(model.peakFormula("true", "default", 10, 3, 4), 23);
  assert.equal(model.peakFormula("false", "off", 10, 3, 4), 25);
});

test("bytes sent per collective are (n-1)/n of the payload for all-gather and 2(n-1)/n for gloo's reduce-scatter, plus a small header", () => {
  for (const [r, p] of CONFIGS) {
    for (const s of model.replay(model.events(r, p))) {
      if (s.kind !== "ag_end" && s.kind !== "rs_end") continue;
      const payload = model.TRACE.units[model.unitOf(s.name)];
      const f = s.kind === "ag_end" ? 3 / 4 : 3 / 2;
      const residual = s.sent - f * payload;
      assert.ok(residual > 0 && residual < 2000, `${r}-${p} ${s.kind} ${s.name}: ${residual}`);
    }
  }
});

test("render() returns the finished figure at the peak with disabled controls", () => {
  const html = view.render({ reshard: "true", prefetch: "explicit" });
  assert.match(html, /<figure class="fr"/);
  assert.match(html, /1,843,696 bytes/);
  assert.match(html, /U_root \+ 3 U_block/);
  const controls = html.match(/<(button|input)[^>]*>/g);
  assert.ok(controls.length >= 9);
  for (const c of controls) assert.match(c, / disabled/);
  assert.equal((html.match(/class="fr-unit /g) ?? []).length, 5);
  assert.doesNotMatch(html, /undefined|NaN/);
  const def = view.render({});
  assert.match(def, /aria-pressed="true"[^>]*>True/);
  for (const [r, p] of CONFIGS)
    for (let at = 0; at < model.events(r, p).length; at++) {
      const b = view.bodyHtml({ reshard: r, prefetch: p, at });
      assert.doesNotMatch(b.status + b.units, /undefined|NaN/);
    }
});
