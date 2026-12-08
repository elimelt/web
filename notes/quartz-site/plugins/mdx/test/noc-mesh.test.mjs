// Checks the NocMesh simulator against references that do not depend on it:
// closed-form hop counts and channel loads for a k x k mesh under XY routing,
// a separate channel-load enumeration written here, the zero-load latency
// those give, and an independent Python simulator of the single-flit, one-VC
// case (content/hardware/computer-architecture/interconnects-noc-dma-experiments/
// noc-latency-model.py, whose per-seed output is noc-mesh.fixture.json).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/noc-mesh/model.ts");
const r = await load("components/noc-mesh/render.ts");
const py = JSON.parse(readFileSync(new URL("./noc-mesh.fixture.json", import.meta.url)));

const close = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: got ${got}, want ${want} ± ${tol}`);
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/** Channel loads by walking XY routes on (x, y) coordinates, independent of model.route. */
function loads(k, flows) {
  const link = new Map();
  const eject = new Map();
  for (const { sx, sy, dx, dy, f } of flows) {
    let x = sx;
    let y = sy;
    while (x !== dx) {
      const nx = x + Math.sign(dx - x);
      const key = `${x},${y}>${nx},${y}`;
      link.set(key, (link.get(key) ?? 0) + f);
      x = nx;
    }
    while (y !== dy) {
      const ny = y + Math.sign(dy - y);
      const key = `${x},${y}>${x},${ny}`;
      link.set(key, (link.get(key) ?? 0) + f);
      y = ny;
    }
    const key = `${dx},${dy}`;
    eject.set(key, (eject.get(key) ?? 0) + f);
  }
  return { link: Math.max(...link.values()), eject: Math.max(...eject.values()) };
}

test("uniform traffic: mean hops 2k/3 and busiest channel k/4 * N/(N-1) (Dally and Towles)", () => {
  for (const k of [4, 6, 8]) {
    const N = k * k;
    const b = m.bounds(k, "uniform", 0, 4);
    close(b.hops, (2 * k) / 3, 1e-9, `hops k=${k}`);
    close(b.gammaMax, (k / 4) * (N / (N - 1)), 1e-9, `gamma k=${k}`);
    close(b.t0, (2 * k) / 3 + 3, 1e-9, `t0 k=${k}`);
  }
});

test("transpose and hotspot channel loads match a separate enumeration and hand counts", () => {
  const k = 4;
  const tflows = [];
  for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) if (x !== y) tflows.push({ sx: x, sy: y, dx: y, dy: x, f: 1 });
  const t = loads(k, tflows);
  const bt = m.bounds(k, "transpose", 0, 4);
  close(bt.gammaMax, Math.max(1, t.link, t.eject), 1e-9, "transpose gamma");
  close(bt.gammaMax, 3, 1e-9, "transpose gamma by hand: (1,0),(2,0),(3,0) all turn south at (0,0)");
  close(bt.hops, (2 * (6 * 1 + 4 * 2 + 2 * 3)) / 12, 1e-9, "transpose hops");
  for (const h of [0.1, 0.2, 0.5]) {
    const flows = [];
    for (let s = 0; s < 16; s++) {
      const hot = s === 0 ? 0 : h;
      for (let d = 0; d < 16; d++) if (d !== s) flows.push({ sx: s % 4, sy: Math.floor(s / 4), dx: d % 4, dy: Math.floor(d / 4), f: (1 - hot) / 15 + (d === 0 ? hot : 0) });
    }
    const l = loads(k, flows);
    const b = m.bounds(k, "hotspot", h, 4);
    close(b.gammaMax, Math.max(1, l.link, l.eject), 1e-9, `hotspot gamma h=${h}`);
    close(b.gammaMax, 15 * h + (1 - h), 1e-9, `hotspot ejection load by hand h=${h}`);
  }
});

test("at very low load, latency equals the zero-load closed form hops + L - 1", () => {
  for (const pattern of m.PATTERNS) {
    const b = m.bounds(4, pattern, m.DEFAULTS.h, 4);
    const res = m.simulate({ ...m.DEFAULTS, pattern, rate: 0.002, warmup: 1000, measure: 150000, seed: 7 });
    assert.ok(res.packets > 800, `${pattern}: ${res.packets} packets`);
    close(res.latency, b.t0, 0.2, `${pattern} zero-load latency`);
  }
});

test("single-flit, one-VC case agrees with the independent Python simulator", () => {
  const rates = [...new Set(py.points.map((p) => p.rate))];
  for (const rate of rates) {
    const pyPts = py.points.filter((p) => p.rate === rate);
    const js = [1, 2, 3].map((seed) => m.simulate({ ...m.DEFAULTS, len: 1, vcs: 1, depth: py.buffer_depth, rate, warmup: py.warmup, measure: py.measure, seed }));
    const pyLat = median(pyPts.map((p) => p.latency));
    const jsLat = median(js.map((x) => x.latency));
    const pyThr = median(pyPts.map((p) => p.throughput));
    const jsThr = median(js.map((x) => x.accepted));
    if (rate <= 0.55) close(jsLat, pyLat, 0.06 * pyLat, `latency at ${rate}`);
    close(jsThr, pyThr, 0.015, `delivered throughput at ${rate}`);
  }
});

test("no channel exceeds one flit per cycle, and saturation stays below the channel-load bound", () => {
  for (const pattern of m.PATTERNS) {
    const b = m.bounds(4, pattern, m.DEFAULTS.h, 4);
    const over = m.simulate(m.withVcs({ ...m.DEFAULTS, pattern, rate: Math.min(1, 1.25 * b.bound) }, 4));
    assert.ok(Math.max(...over.link) <= 1 && Math.max(...over.eject) <= 1, `${pattern}: a channel over 1 flit/cycle`);
    assert.ok(over.worst < 0.95, `${pattern}: some node should fall behind above the bound (worst ${over.worst})`);
    if (pattern !== "uniform") {
      const under = m.simulate(m.withVcs({ ...m.DEFAULTS, pattern, rate: 0.75 * b.bound }, 2));
      assert.ok(under.worst >= 0.95, `${pattern}: every node keeps up at 0.75 of the bound (worst ${under.worst})`);
    }
  }
});

test("XY routing with wormhole flow control does not deadlock at full injection", () => {
  for (const vcs of [1, 2, 4]) {
    const res = m.simulate(m.withVcs({ ...m.DEFAULTS, rate: 1, warmup: 500, measure: 3000 }, vcs));
    assert.ok(res.accepted > 0.5, `vcs ${vcs}: delivered ${res.accepted}`);
  }
});

test("render produces both panels, and two copies share no ids", () => {
  const html = r.render({ pattern: "hotspot", vcs: 4, rate: 0.2 });
  assert.match(html, /data-part="mesh"/);
  assert.match(html, /data-part="curve"/);
  assert.match(html, /noc-hot/);
  assert.doesNotMatch(html, /\sid="/);
  assert.equal(r.stateFrom({ rate: 0.33 }).rate, 0.34);
});
