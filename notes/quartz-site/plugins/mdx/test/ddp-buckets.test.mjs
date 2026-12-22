// Checks the DDP bucket cutter against independent references:
// - ddp-buckets.gen.py, a separate Python replay of the same queue model,
//   for random cuts (ddp-buckets.fixture.json);
// - the alpha-beta fit recorded in results-timing.json, refitted here;
// - the recorded runs in replay.json: the reducer rule reproduces every
//   recorded bucket layout, and the launch rule fed each run's own ready
//   times reproduces its recorded launch times within the hook overhead;
// - replay.json against results-timing.json (it was copied from the retired
//   ddp-overlap figure, so its consistency checks move here);
// - the closed form of the note for equal buckets on a uniform timeline.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "ddp-buckets.fixture.json"), "utf8"));
const results = JSON.parse(
  readFileSync(path.join(here, "../../../../content/ml/training-systems/distributed/data-parallelism/results-timing.json"), "utf8"),
);
const m = await load("components/ddp-buckets/model.ts");
const view = await load("components/ddp-buckets/render.ts");

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test("random cuts match the separate Python replay", () => {
  assert.ok(fixture.cases.length >= 30);
  for (const c of fixture.cases) {
    const cut = [...c.seams].map((ch) => ch === "1");
    const r = m.simulate(cut);
    assert.equal(r.buckets.length, c.buckets.length);
    r.buckets.forEach((b, k) => {
      const [launch, finish, bytes] = c.buckets[k];
      assert.equal(b.bytes, bytes);
      close(b.launch, launch, 1e-5, `launch ${k}`);
      close(b.finish, finish, 1e-5, `finish ${k}`);
    });
    close(r.exposed, c.exposed, 1e-5, "exposed");
  }
});

test("alpha and beta are the least-squares fit of the isolated sweep", () => {
  const f = m.fitAlphaBeta();
  close(f.alpha, fixture.fit.alpha_ms, 1e-9, "alpha vs Python");
  close(f.beta, fixture.fit.beta_bytes_per_ms, 1e-3, "beta vs Python");
  close(m.ALPHA_MS, f.alpha, 5e-4, "published alpha");
  close(m.BETA_BPMS / 1e6, f.beta / 1e6, 5e-4, "published beta");
  assert.equal(m.ALPHA_MS, results.alpha_beta_fit.alpha_ms);
});

test("the reducer rule reproduces every recorded layout", () => {
  for (const k of m.KEYS) {
    const want = m.REPLAY.configs[k].buckets.map((b) => [...b.params].sort((x, y) => x - y));
    const got = m.ddpLayout(k).map((b) => [...b].sort((x, y) => x - y));
    assert.deepEqual(got, want, k);
    assert.equal(m.matchRecorded(m.ddpCut(k)) !== null, true);
  }
});

test("the launch rule reproduces recorded launch times", () => {
  for (const k of m.KEYS) {
    const rec = m.REPLAY.configs[k];
    const launches = m.launches(m.ddpCut(k), m.ORDER.map((p) => rec.ready[p]));
    const lag = launches.map((t, i) => rec.buckets[i].launch - t);
    // The reducer launches after the hook of the bucket's last gradient: never
    // before the rule's time, usually within a millisecond of it.
    for (const d of lag) assert.ok(d >= -0.05 && d < 8, `${k}: lag ${d}`);
    const sorted = [...lag].sort((a, b) => a - b);
    assert.ok(sorted[Math.floor(sorted.length / 2)] < 1, `${k}: median lag ${sorted[Math.floor(sorted.length / 2)]}`);
  }
});

test("replay.json agrees with results-timing.json", () => {
  for (const k of m.KEYS) {
    const rec = m.REPLAY.configs[k];
    assert.deepEqual(rec.summary.exposed, results.configs[k].exposed);
    assert.equal(rec.buckets.length, rec.summary.buckets);
  }
  assert.deepEqual(m.REPLAY.local_backward_ms, results.local.backward);
  assert.equal(m.SIZES.reduce((a, b) => a + b, 0), 101890048);
});

test("equal buckets on a uniform timeline follow the note's closed form", () => {
  // Psi bytes produced uniformly over C ms in n equal buckets of one tensor each.
  const C = 126;
  const alpha = 0.84;
  const beta = 1.01e6;
  for (const n of [1, 2, 4, 8, 16, 30, 64]) {
    const psi = 101.9e6;
    const b = psi / n;
    const ready = Array.from({ length: n }, (_, i) => ((i + 1) * C) / n);
    const sizes = new Array(n).fill(b);
    const cut = new Array(n - 1).fill(true);
    const r = m.simulate(cut, { ready, sizes, alpha, beta });
    const E = Math.max((b * C) / psi + (psi * alpha) / b + psi / beta - C, alpha + b / beta);
    close(r.exposed, E, 1e-6, `n=${n}`);
  }
});

test("render returns the finished figure with controls disabled", () => {
  const html = view.render({});
  assert.match(html, /^<figure class="ddpb"/);
  assert.equal((html.match(/data-seam="/g) || []).length, 2 * (m.N - 1));
  const buttons = html.match(/<button[^>]*>/g);
  assert.ok(buttons.length >= 7);
  for (const b of buttons) assert.match(b, /disabled/);
  assert.match(html, /5 buckets/);
  assert.match(html, /bucket_cap_mb=None/);
  assert.match(view.render({ preset: "5" }), /13 buckets/);
});
