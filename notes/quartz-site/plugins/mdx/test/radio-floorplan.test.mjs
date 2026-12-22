// Checks the radio floor plan: hidden and exposed labels against their
// definitions by brute force, saturated slotted CSMA against its closed form,
// and all three protocols against a separate Python simulator
// (content/.../wireless-radio-floorplan/reference.py) replaying the same seeds.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/radio-floorplan/model.ts");
const { mulberry32 } = await load("shared/random.ts");
const ref = JSON.parse(
  readFileSync(new URL("../../../../content/systems/networks/2-direct-links/wireless-radio-floorplan/sims.json", import.meta.url), "utf8"),
);

const sceneOf = (nodes, flows) => ({
  nodes: nodes.map(([x, y], i) => ({ id: `N${i}`, kind: "sta", x, y })),
  flows: flows.map(([s, r]) => ({ from: `N${s}`, to: `N${r}` })),
});

test("hidden and exposed labels match their definitions on random floor plans", () => {
  const r = mulberry32(7);
  let hidden = 0;
  let exposed = 0;
  for (let k = 0; k < 3000; k++) {
    const n = 4 + Math.floor(r() * 3);
    const nodes = Array.from({ length: n }, () => [1 + r() * 58, 1 + r() * 34]);
    const flows = [
      [0, 1],
      [2, 3],
    ];
    if (n > 4 && r() < 0.5) flows.push([4, r() < 0.5 ? 1 : 3]);
    const scene = sceneOf(nodes, flows);
    const d = (i, j) => Math.hypot(nodes[i][0] - nodes[j][0], nodes[i][1] - nodes[j][1]);
    const near = (i, j) => d(i, j) <= 15;
    const expect = [];
    for (let a = 0; a < flows.length; a++)
      for (let b = 0; b < flows.length; b++) {
        if (a === b) continue;
        const [sa, ra] = flows[a];
        const [sb, rb] = flows[b];
        // Hidden: sb is out of carrier-sense range of sa, inside range of ra.
        if (!near(sa, sb) && near(sb, ra)) expect.push(`hidden ${a} ${b}`);
        // Exposed: the senders sense each other, but each transmission alone
        // would leave the other receiver undisturbed.
        if (a < b && near(sa, sb) && !near(sa, rb) && !near(sb, ra) && ra !== rb) expect.push(`exposed ${a} ${b}`);
      }
    const got = m.classify(scene).map((p) => `${p.kind} ${p.a} ${p.b}`);
    assert.deepEqual(got.sort(), expect.sort(), JSON.stringify(nodes));
    hidden += got.filter((g) => g.startsWith("hidden")).length;
    exposed += got.filter((g) => g.startsWith("exposed")).length;
  }
  assert.ok(hidden > 200 && exposed > 100, `${hidden} hidden, ${exposed} exposed`);
});

test("two saturated CSMA senders that hear each other match the closed form", () => {
  // Each busy period of T slots is followed by one slot in which the channel
  // reads busy; every other slot is a contention slot with outcome
  // probabilities idle (1-p)^2, one sender 2p(1-p), both p^2. Frames per slot:
  // P_success / (P_idle + (1 - P_idle)(T + 1)).
  const p = m.P;
  const T = m.DATA;
  const Pi = (1 - p) ** 2;
  const cycle = Pi + (1 - Pi) * (T + 1);
  const slots = 400000;
  // All four radios in range: a collision destroys both frames.
  const close = sceneOf([[20, 18], [25, 18], [22, 22], [27, 22]], [[0, 1], [2, 3]]);
  const a = m.simulate(close, "csma", slots, 99);
  const rate = (a.delivered[0] + a.delivered[1]) / slots;
  const expect = (2 * p * (1 - p)) / cycle;
  assert.ok(Math.abs(rate / expect - 1) < 0.02, `${rate} vs ${expect}`);
  // Exposed senders: a simultaneous start delivers both frames.
  const exposed = m.simulate(m.PRESETS.cells.scene, "csma", slots, 99);
  const rate2 = (exposed.delivered[0] + exposed.delivered[1]) / slots;
  const expect2 = (2 * p) / cycle;
  assert.ok(Math.abs(rate2 / expect2 - 1) < 0.02, `${rate2} vs ${expect2}`);
});

test("the presets replay the Python simulator's delivered counts exactly", () => {
  for (const [name, counts] of Object.entries(ref.presets)) {
    for (const proto of ["csma", "maca", "dcf"]) {
      assert.deepEqual(m.simulate(m.PRESETS[name].scene, proto).delivered, counts[proto], `${name} ${proto}`);
    }
  }
});

test("random floor plans replay the Python simulator exactly", () => {
  assert.equal(ref.random.length, 40);
  for (const r of ref.random) {
    const scene = sceneOf(r.nodes, r.flows);
    for (const proto of ["csma", "maca", "dcf"]) {
      assert.deepEqual(m.simulate(scene, proto, 3000, r.seed).delivered, r.delivered[proto], `${JSON.stringify(r.nodes)} ${proto}`);
    }
  }
});

test("RTS/CTS lifts the hidden-terminal pair; with ACKs it does not help the exposed pair", () => {
  const share = (scene, p) => m.simulate(scene, p).share.reduce((x, y) => x + y, 0);
  const hidden = m.PRESETS.hidden.scene;
  assert.ok(share(hidden, "dcf") > 1.5 * share(hidden, "csma"));
  const cells = m.PRESETS.cells.scene;
  assert.ok(share(cells, "dcf") < share(cells, "csma"));
});

test("render returns the finished figure with its controls disabled", async () => {
  const { render } = await load("components/radio-floorplan/render.ts");
  const html = render({});
  assert.match(html, /^<figure class="radio-floorplan" data-preset="cells">/);
  assert.equal((html.match(/class="radio-floorplan-node /g) ?? []).length, 4);
  assert.match(html, /<select name="preset" disabled>/);
  assert.equal((html.match(/<(button|input|select)\b/g) ?? []).length, 1);
  assert.match(html, /radio-floorplan-tag-exposed/);
  const counts = ref.presets.cells.csma;
  assert.ok(html.includes(`${Math.round((100 * counts[0] * m.DATA) / m.SLOTS)}%`));
  const h = render({ preset: "hidden" });
  assert.equal((h.match(/radio-floorplan-tag-hidden/g) ?? []).length, 2);
});
