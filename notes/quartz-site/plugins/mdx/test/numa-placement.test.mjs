// Checks the NUMA placement figure's fluid model against numa-placement.gen.py
// (a separate solver that bisects on the fill level), and against closed forms
// for symmetric placements and the note's break-even memory fraction.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/numa-placement/model.ts");
const { render } = await load("components/numa-placement/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./numa-placement.fixture.json", import.meta.url), "utf8"));
const close = (a, b, msg, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${msg}: ${a} vs ${b}`);

test("rates match the bisection solver on 300 random placements", () => {
  let congested = 0;
  for (const c of fixture.cases) {
    const r = m.evaluate({ core: c.core, pages: c.pages });
    r.rate.forEach((x, i) => close(x, c.rate[i], `rate ${i} ${JSON.stringify(c)}`));
    r.mem.forEach((x, k) => close(x, c.mem[k], `mem ${k}`));
    close(r.link, c.link, "link");
    if (r.saturated.length) congested++;
  }
  assert.ok(congested > 50 && congested < 280, `congested cases: ${congested}`);
});

// Unlimited bandwidth isolates the latency model.
const free = { ...m.PARAMS, memCap: 1e9, linkCap: 1e9 };
const R = 21 / 10;

test("closed forms for all-local, all-remote and interleaved pages", () => {
  const core = [0, 1, 2, 3, 2, 3];
  const k = [1, 1, 2, 2, 2, 2];
  const local = m.evaluate(m.START, free);
  local.rate.forEach((x, i) => close(x, 1 / k[i], `local ${i}`));
  const remote = m.evaluate({ core, pages: m.DATA.map(() => [1, 1, 1, 1]) }, free);
  remote.rate.forEach((x, i) => close(x, 1 / k[i] / (1 + m.THREADS[i].f * (R - 1)), `remote ${i}`));
  const inter = m.evaluate(m.interleave(m.START), free);
  inter.rate.forEach((x, i) => close(x, 1 / k[i] / (1 + (m.THREADS[i].f * (R - 1)) / 2), `interleave ${i}`));
});

test("interleaved threads see the same average cost wherever they run", () => {
  for (let core = 0; core < m.CORES; core++) {
    const p = m.interleave({ core: [core, 0, 1, 2, 3, 5], pages: m.START.pages });
    const r = m.evaluate(p, free);
    close(r.cost[0], (1 + R) / 2, `cost on core ${core}`);
  }
});

test("at the note's break-even fraction, a remote idle core equals half a local core", () => {
  // 1 / (1 + f (r - 1)) = 1/2  <=>  f = 1 / (r - 1).
  const f = 1 / (R - 1);
  const prm = { ...free, threads: [{ name: "X", f, data: 0 }, { name: "Y", f: 0, data: 1 }] };
  const pages = [[0, 0, 0, 0], [0, 0, 0, 0]];
  const shared = m.evaluate({ core: [0, 0], pages }, prm).rate[0];
  const moved = m.evaluate({ core: [4, 0], pages }, prm).rate[0];
  close(shared, 0.5, "shared");
  close(moved, 0.5, "moved");
  // The note's example: f = 0.5 and r = 1.5 give 80% of the local rate.
  const note = { ...prm, slit: [[10, 15], [15, 10]], threads: [{ name: "X", f: 0.5, data: 0 }, { name: "Y", f: 0, data: 1 }] };
  close(m.evaluate({ core: [4, 0], pages }, note).rate[0], 0.8, "note example");
});

test("no resource is ever over capacity, and a saturated one is exactly full", () => {
  for (const c of fixture.cases) {
    const r = m.evaluate({ core: c.core, pages: c.pages });
    for (const x of r.mem) assert.ok(x <= m.MEM_CAP + 1e-9);
    assert.ok(r.link <= m.LINK_CAP + 1e-9);
    r.rate.forEach((x, i) => assert.ok(x <= r.cap[i] + 1e-12 && x >= 0));
  }
});

test("the opening placement saturates node 0's controller; first touch after spreading relieves it", () => {
  const start = m.evaluate(m.START);
  assert.deepEqual(start.saturated, ["mem0"]);
  const spread = m.firstTouch({ core: [0, 4, 1, 5, 2, 3], pages: m.START.pages });
  const r = m.evaluate(spread);
  assert.ok(r.throughput > start.throughput + 2);
  // Serial initialization with the same threads puts every page back on node 0.
  assert.ok(m.evaluate(m.serialInit(spread)).saturated.includes("mem0"));
});

test("render returns the finished figure with its controls disabled", () => {
  const html = render({});
  assert.match(html, /<figure class="numa-placement">/);
  assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html));
  assert.ok(!/tabindex=/.test(html));
  assert.equal((html.match(/<svg/g) || []).length, 2);
  assert.match(html, /3\.20/);
});
