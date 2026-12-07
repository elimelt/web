// Checks the http-waterfall page-load model against an independent Python
// implementation (http-experiments/model_reference.py), against the
// round-trip counts of the idealized model in the note, and checks that the
// figure's recorded data matches the summarized runs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/http-waterfall/model.ts");
const r = await load("components/http-waterfall/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const lab = path.join(here, "../../../../content/systems/networks/5-application/http-experiments");
const json = (p) => JSON.parse(readFileSync(p, "utf8"));

test("matches the offset-based reference simulation", () => {
  const cases = json(path.join(here, "http-waterfall.fixture.json"));
  assert.ok(cases.length >= 100);
  for (const c of cases) {
    const got = m.simulate(c.proto, c.k, { rttMs: c.rtt, rateMbit: c.rate }, { objects: c.objects, size: c.size });
    const tag = `${c.proto} k=${c.k} rtt=${c.rtt} rate=${c.rate} n=${c.objects} size=${c.size}`;
    assert.ok(Math.abs(got.plt - c.plt) < 1e-6, `${tag}: plt ${got.plt} vs ${c.plt}`);
    assert.equal(got.conns, c.conns, tag);
    got.recs.forEach((rec, i) => {
      assert.ok(Math.abs(rec.end - c.end[i]) < 1e-5, `${tag} obj ${rec.obj} end`);
      assert.ok(Math.abs(rec.first - c.first[i]) < 1e-5, `${tag} obj ${rec.obj} first`);
    });
  }
});

test("idealized round-trip counts with an infinitely fast link", () => {
  const rtt = 80;
  for (const n of [1, 4, 6, 7, 13, 30]) {
    for (const [proto, k] of [["h10", 1], ["h10", 6], ["h11", 1], ["h11", 6], ["h11", 3], ["h2", 1]]) {
      // 600-byte objects: every response, and the multiplexed batch while it fits, is one window.
      if (proto === "h2" && n * (600 + m.H2_HEAD + m.H2_FRAME_HEAD) > m.IW * m.MSS) continue;
      const got = m.simulate(proto, k, { rttMs: rtt, rateMbit: 1e9 }, { objects: n, size: 600 }).plt;
      const want = rtt * m.idealRtts(proto, k, n);
      assert.ok(Math.abs(got - want) < 1e-6, `${proto} k=${k} n=${n}: ${got} vs ${want}`);
    }
  }
  // The note's worked example: 1 HTML + 10 images at 50 ms.
  assert.equal(m.idealRtts("h10", 1, 10) * 50, 1100);
  assert.equal(m.idealRtts("h10", 6, 10) * 50, 300);
  assert.equal(m.idealRtts("h11", 1, 10) * 50, 600);
  assert.equal(m.idealRtts("h2", 1, 10) * 50, 150);
});

test("slow start: a 15-segment object takes one extra round trip on a new connection", () => {
  const p = { rttMs: 100, rateMbit: 1e9 };
  const one = m.simulate("h10", 1, p, { objects: 1, size: 20480 }).plt;
  assert.ok(Math.abs(one - 100 * (3 + 3)) < 1e-6, `${one}`);
  const warm = m.simulate("h11", 1, p, { objects: 3, size: 20480 }).plt;
  // HTML: handshake + 2 flights; each later object fits the grown window.
  assert.ok(Math.abs(warm - 100 * (3 + 3)) < 1e-6, `${warm}`);
});

test("a slow link: page load time approaches the bytes divided by the rate", () => {
  const p = { rttMs: 1, rateMbit: 1 };
  const page = { objects: 30, size: 20480 };
  const t = m.simulate("h2", 1, p, page).plt;
  const bytes = 31 * 20480;
  const floor = (bytes * 8) / 1e3; // ms at 1 Mbit/s
  assert.ok(t > floor && t < floor * 1.1, `${t} vs ${floor}`);
});

test("the figure's data are the summarized runs", () => {
  const fig = json(path.join(lab, "waterfalls.json"));
  const sum = json(path.join(lab, "summary.json"));
  assert.equal(Object.keys(fig.paths).length, 6);
  for (const row of sum.results) {
    const run = fig.paths[`${row.rtt_ms}-${row.rate_mbit}`][`${row.mode}-${row.k}`];
    const xs = [...row.plt_ms].sort((a, b) => a - b);
    assert.equal(row.runs, 5);
    assert.deepEqual(run.plt, [row.median_ms, row.min_ms, row.max_ms]);
    assert.equal(row.median_ms, xs[2]);
    const ends = run.recs.map((a) => a[7]);
    assert.ok(Math.abs(Math.max(...ends) - row.median_ms) <= 0.1, `${row.mode} ${row.k}`);
    assert.equal(run.recs.length, fig.objects + 1);
    // Timestamps are ordered within every response.
    for (const a of run.recs) {
      const [, , queued, open, connected, req, first, end] = a;
      if (open >= 0) assert.ok(open <= connected && connected <= req + 0.1);
      assert.ok(queued <= req + 0.1 && req <= first && first <= end);
    }
  }
});

test("renders a finished, disabled figure; two copies share no ids", () => {
  const html = r.render({});
  assert.match(html, /<svg viewBox="0 0 640 390"/);
  for (const t of ["HTTP/1.0, 6 at a time", "HTTP/1.1 persistent, 6 connections", "HTTP/2, one connection"]) assert.ok(html.includes(t), t);
  for (const b of html.match(/<(button|input)[^>]*>/g)) assert.match(b, /disabled/);
  assert.ok(!/\sid="/.test(html));
  const model = r.render({ src: "model", rtt: 100, rate: 100, k: 1 });
  const readout = model.match(/<p class="hw-readout"[^>]*>(.*?)<\/p>/s)[1];
  assert.match(readout, /Model: HTTP\/1\.0/);
  assert.ok(!readout.includes("Measured"));
  assert.match(html, /<input type="range" name="n"[^>]*aria-valuetext="\d+ objects"/);
});

test("tick labels stay inside the chart and read as seconds past 1 s", () => {
  assert.equal(r.tickLabel(1500, 500, 9000), "1.5 s");
  assert.equal(r.tickLabel(2000, 2000, 9800), "2 s");
  assert.equal(r.tickLabel(150, 50, 300), "150 ms");
  assert.equal(r.tickLabel(0, 500, 3000), "0");
  for (const tmax of [97, 230, 1003, 4100, 9900]) {
    const step = r.tickStep(tmax);
    assert.ok(tmax / step <= 6 && tmax / step > 2, `${tmax}: ${step}`);
  }
});
