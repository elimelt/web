// The bottleneck-bounds figure's model against independent references: a
// direct solve of the network's continuous-time Markov chain in Python
// (content/systems/scheduling/0-foundations/littles-law-lab/ctmc_reference.py,
// output committed as ctmc_reference.json), closed forms for special cases,
// and the asymptotic bounds of operational analysis.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const lab = path.join(here, "../../../../content/systems/scheduling/0-foundations/littles-law-lab");
const ref = JSON.parse(readFileSync(path.join(lab, "ctmc_reference.json"), "utf8"));
const m = await load("components/bottleneck-bounds/model.ts");
const r = await load("components/bottleneck-bounds/render.ts");
const data = await load("components/bottleneck-bounds/measured.ts");

const close = (got, want, rel, msg) => assert.ok(Math.abs(got - want) <= rel * Math.abs(want), `${msg}: ${got} vs ${want}`);

const net = (Z, d0, cpu, io, servers) => ({
  think: Z,
  stations: [
    { key: "net", label: "net", demand: d0, servers: Infinity },
    { key: "cpu", label: "cpu", demand: cpu, servers: 1 },
    { key: "io", label: "io", demand: io, servers },
  ],
});

test("MVA matches the Python CTMC solve to 1e-9 relative, including multi-server stations", () => {
  assert.ok(ref.length >= 20);
  for (const c of ref) {
    const pt = m.mva(net(c.Z, c.d0, c.dcpu, c.dio, c.m), c.N)[c.N - 1];
    close(pt.x, c.X_per_ms, 1e-9, `X at N=${c.N}, m=${c.m}`);
    close(pt.r, c.R_ms, 1e-9, `R at N=${c.N}, m=${c.m}`);
  }
});

test("one single-server station with no think time: X = 1/D for every N (always busy)", () => {
  const pts = m.mva({ think: 0, stations: [{ key: "a", label: "a", demand: 4, servers: 1 }] }, 10);
  for (const p of pts) close(p.x, 0.25, 1e-12, `N=${p.n}`);
});

test("machine-repairman closed form (M/M/1 with N sources) matches MVA", () => {
  // Finite-source single server: p0 = 1 / sum_{j=0..N} N!/(N-j)! (S/Z)^j, X = (1 - p0)/S.
  const S = 3, Z = 20;
  for (const N of [1, 2, 5, 9, 15]) {
    let sum = 0, term = 1;
    for (let j = 0; j <= N; j++) {
      sum += term;
      term *= (N - j) * (S / Z);
    }
    const x = (1 - 1 / sum) / S;
    const pt = m.mva({ think: Z, stations: [{ key: "a", label: "a", demand: S, servers: 1 }] }, N)[N - 1];
    close(pt.x, x, 1e-10, `N=${N}`);
  }
});

test("an m-server station with as many servers as clients behaves as a delay", () => {
  const a = m.mva(net(5, 1, 0.001, 7, 6), 6);
  const b = m.mva(net(5, 1, 0.001, 7, Infinity), 6);
  for (let i = 0; i < 6; i++) close(a[i].x, b[i].x, 1e-6, `N=${i + 1}`);
});

test("MVA lies inside the asymptotic bounds, obeys N = X(R + Z), and the bounds meet at N*", () => {
  for (const [Z, d0, cpu, io, s] of [[10, 1.5, 2.2, 6.4, 2], [0, 0.2, 1, 5, 1], [30, 2, 4, 3, 3], [10, 1.5, 2.2, 6.4, 4]]) {
    const n = net(Z, d0, cpu, io, s);
    const b = m.bounds(n);
    close(m.xUpper(b, Z, b.nstar), b.xmax, 1e-12, "bounds meet at N*");
    close(b.nstar / (b.total + Z), b.xmax, 1e-12, "N*/(D+Z) = 1/Dmax");
    for (const p of m.mva(n, 40)) {
      assert.ok(p.x <= m.xUpper(b, Z, p.n) * (1 + 1e-12), `X above optimistic bound at N=${p.n}`);
      assert.ok(p.x >= m.xLower(b, Z, p.n) * (1 - 1e-12), `X below pessimistic bound at N=${p.n}`);
      assert.ok(p.r >= m.rLower(b, Z, p.n) * (1 - 1e-12), `R below bound at N=${p.n}`);
      close(p.x * (p.r + Z), p.n, 1e-12, `Little at N=${p.n}`);
      close(p.q.reduce((a, v) => a + v, 0) + p.x * Z, p.n, 1e-9, `queue lengths sum to N at N=${p.n}`);
    }
  }
});

test("bottleneck is the largest demand per server, delays excluded", () => {
  assert.equal(m.bounds(net(10, 50, 2, 6, 2)).bottleneck, "io");
  assert.equal(m.bounds(net(10, 50, 2, 6, 4)).bottleneck, "cpu");
  close(m.bounds(net(10, 50, 2, 6, 4)).xmax, 0.5, 1e-12, "1/D_cpu");
});

test("measured data and rendered figure", () => {
  assert.equal(data.CONFIGS.length, 2);
  for (const c of data.CONFIGS) {
    assert.ok(c.points.length >= 8);
    for (const p of c.points) assert.ok(p.xlo <= p.x && p.x <= p.xhi && p.rlo <= p.r && p.r <= p.rhi);
    const html = r.render({ preset: c.key });
    assert.match(html, /<figure class="bb"/);
    assert.equal((html.match(/class="bb-pt"/g) ?? []).length, c.points.length, "measured points drawn at preset demands");
    assert.ok(!/NaN|undefined|Infinity/.test(html), "no bad numbers in markup");
    const moved = r.chart(c, { ...r.paramsOf(c), cpu: c.cpu + 1 }, "x");
    assert.ok(!/class="bb-pt"/.test(moved), "measured points hidden off-preset");
    assert.ok(!/NaN|undefined/.test(r.chart(c, r.paramsOf(c), "r")));
  }
});
