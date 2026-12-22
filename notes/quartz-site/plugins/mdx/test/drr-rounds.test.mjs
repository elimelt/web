// Checks the DRR figure's model against fq.py (content/systems/scheduling/
// 3-network-and-packet/fq-experiments), a separate Python implementation of
// fluid GPS, WFQ and event-driven DRR, through drr-rounds.fixture.json, and
// against two published bounds: WFQ finishes each packet at most Lmax after
// GPS (Parekh and Gallager 1993, Theorem 1), and DRR's deficit counter stays
// in [0, Lmax) (Shreedhar and Varghese 1996, Lemma 1).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/drr-rounds/model.ts");
const r = await load("components/drr-rounds/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./drr-rounds.fixture.json", import.meta.url)));

const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);

function compare(c, label) {
  const sim = m.simulate(c.flows, c.quantum);
  assert.equal(sim.packets.length, c.gps.length, label);
  // fq.py lists packets flow by flow, in queue order, as the model does.
  sim.packets.forEach((p, i) => {
    close(p.gps, c.gps[i], `${label} gps ${i}`);
    close(p.wfq, c.wfq[i], `${label} wfq ${i}`);
    close(p.drr, c.drr[i], `${label} drr ${i}`);
  });
  assert.equal(sim.visits.length, c.visits, `${label} visits`);
  let k = 0;
  for (const round of c.deficits) for (const d of round) assert.equal(sim.visits[k++].after, d, `${label} deficit`);
  return sim;
}

test("presets match the Python reference", () => {
  for (const [key, c] of Object.entries(fixture.presets)) {
    const flows = m.PRESETS[key].flows.map((f) => f.sizes);
    assert.deepEqual(flows, c.flows, key);
    assert.equal(m.PRESETS[key].quantum, c.quantum, key);
    compare(c, key);
  }
});

test("random cases match the Python reference", () => {
  fixture.random.forEach((c, i) => compare(c, `random ${i}`));
});

test("the worked example: DRR order and GPS finish times", () => {
  const sim = m.simulate(m.PRESETS.abc.flows.map((f) => f.sizes), 500);
  const names = ["A", "B", "C"];
  const order = [...sim.packets].sort((a, b) => a.drr - b.drr).map((p) => names[p.flow]).join("");
  assert.equal(order, "CCCCCABCCCCCBABA");
  // Fluid: C finishes at 3 * 1000 (three flows share), B at 3000 + 2 * 800, A at 5800.
  assert.equal(sim.packets[sim.byFlow[2][9]].gps, 3000);
  assert.equal(sim.packets[sim.byFlow[1][2]].gps, 4600);
  assert.equal(sim.packets[sim.byFlow[0][2]].gps, 5800);
  assert.equal(sim.visits.length, 12);
});

test("WFQ lag behind GPS stays within Lmax; DRR deficit within [0, Lmax)", () => {
  let x = 12345;
  const rnd = () => ((x = (x * 1103515245 + 12345) >>> 0) / 2 ** 32);
  for (let t = 0; t < 300; t++) {
    const n = 1 + Math.floor(rnd() * 6);
    const flows = Array.from({ length: n }, () => Array.from({ length: 1 + Math.floor(rnd() * 12) }, () => 40 + Math.floor(rnd() * 1475)));
    const q = [50, 300, 1000, 1514, 3000][Math.floor(rnd() * 5)];
    const sim = m.simulate(flows, q);
    assert.ok(m.maxLag(sim, "wfq") <= sim.lmax + 1e-9);
    for (const v of sim.visits) assert.ok(v.after >= 0 && v.after < sim.lmax);
    const total = flows.flat().reduce((a, b) => a + b, 0);
    assert.equal(sim.total, total);
  }
});

test("render: one timeline per quantum, drawn from the simulation, no controls", () => {
  const html = r.render({ preset: "abc" });
  assert.match(html, /<figure class="drr"/);
  assert.doesNotMatch(html, /<(button|input|select)\b/, "a static figure has no controls");
  assert.doesNotMatch(html, /NaN|undefined/);
  const quanta = [...html.matchAll(/<section class="drr-panel" data-quantum="(\d+)">/g)].map((x) => Number(x[1]));
  assert.deepEqual(quanta, [100, 500, 3000]);
  const chunks = html.split('<section class="drr-panel"').slice(1);
  chunks.forEach((chunk, i) => {
    const sim = m.simulate(m.PRESETS.abc.flows.map((f) => f.sizes), quanta[i]);
    // One transmission and one connector per packet; red exactly where DRR is later than GPS.
    assert.equal((chunk.match(/class="drr-tx"/g) || []).length, sim.packets.length);
    assert.equal((chunk.match(/class="drr-link drr-late/g) || []).length, sim.packets.filter((p) => p.drr > p.gps).length);
    assert.ok(chunk.includes(`${sim.visits.length} visits`), `q=${quanta[i]} visits`);
  });
  // The numbers the note cites: 58 visits at 100 B with no packet late; 12 at 500 B, the latest 400 after GPS.
  assert.match(chunks[0], /58 visits; no packet leaves later than GPS/);
  assert.match(chunks[1], /12 visits; 4 of 16 packets leave after GPS, the latest 400 byte-times after/);
  // Only the last panel carries the axis.
  assert.equal((html.match(/byte-times<\/text>/g) || []).length, 1);
});

test("quanta come from the attribute when valid, else the defaults", () => {
  assert.deepEqual(r.quantaOf("abc", "500 100"), [100, 500]);
  assert.deepEqual(r.quantaOf("abc", "50,20000"), [50]);
  assert.deepEqual(r.quantaOf("abc", "1"), [100, 500, 3000]);
  assert.deepEqual(r.quantaOf("abc", "x"), [100, 500, 3000]);
  assert.deepEqual(r.quantaOf("trace", undefined), [100, 1514, 3000]);
  assert.match(r.render({ preset: "nope" }), /data-preset="abc"/);
});
