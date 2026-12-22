// Checks the hop pipeline's event model against the closed forms for
// store-and-forward and cut-through paths, on random paths.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/hop-pipeline/model.ts");
const rnd = (await load("shared/random.ts")).mulberry32;

const close = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-12 + 1e-9 * Math.abs(b), `${msg}: ${a} vs ${b}`);
const pick = (r, xs) => xs[Math.floor(r() * xs.length)];
const sumP = (links) => links.reduce((s, l) => s + l.length / m.SPEED, 0);

function randomPath(r, { h, k, cut = false, header = 0, equalRates = false }) {
  const rate = pick(r, m.RATES);
  const links = Array.from({ length: h }, () => ({ rate: equalRates ? rate : pick(r, m.RATES), length: pick(r, m.LENGTHS) }));
  return { links, cut: new Array(h - 1).fill(cut), bytes: pick(r, m.SIZES), packets: k, header, ctBytes: m.CT_BYTES };
}

test("one packet, store-and-forward: the sum of L/R_i + P_i over the links", () => {
  const r = rnd(1);
  for (let n = 0; n < 300; n++) {
    const path = randomPath(r, { h: 1 + Math.floor(r() * 6), k: 1, header: pick(r, [0, 58]) });
    const L = 8 * (path.bytes + path.header);
    const expect = path.links.reduce((s, l) => s + L / l.rate + l.length / m.SPEED, 0);
    close(m.simulate(path).latency, expect, JSON.stringify(path));
  }
});

test("k equal packets on equal links: (h + k - 1) L / (kR) + sum P", () => {
  const r = rnd(2);
  for (let n = 0; n < 300; n++) {
    const h = 1 + Math.floor(r() * 6);
    const k = pick(r, [1, 2, 4, 5, 8, 10, 25, 100, 500, 1000]);
    const path = randomPath(r, { h, k, equalRates: true });
    path.bytes = 1e6; // divisible by every k above, so the packets are equal
    const R = path.links[0].rate;
    const expect = ((h + k - 1) * 8 * path.bytes) / (k * R) + sumP(path.links);
    close(m.simulate(path).latency, expect, `h=${h} k=${k}`);
  }
});

test("k equal packets on unequal links: sum P + sum s/R_i + (k - 1) s / R_min", () => {
  // Store-and-forward with back-to-back packets: the bottleneck link sends
  // the k - 1 later packets while the first one crosses the whole path.
  const r = rnd(3);
  for (let n = 0; n < 300; n++) {
    const k = pick(r, [1, 2, 4, 8, 10, 40]);
    const path = randomPath(r, { h: 1 + Math.floor(r() * 6), k, header: 58 });
    path.bytes = 1e6;
    const s = 8 * (path.bytes / k + path.header);
    const Rmin = Math.min(...path.links.map((l) => l.rate));
    const expect = sumP(path.links) + path.links.reduce((a, l) => a + s / l.rate, 0) + ((k - 1) * s) / Rmin;
    close(m.simulate(path).latency, expect, JSON.stringify(path.links));
  }
});

test("cut-through on non-increasing rates: sum P + sum over switches of header/R_i + L/R_last", () => {
  const r = rnd(4);
  for (let n = 0; n < 300; n++) {
    const path = randomPath(r, { h: 1 + Math.floor(r() * 6), k: 1, cut: true, header: 58 });
    path.links.sort((a, b) => b.rate - a.rate);
    const L = 8 * (path.bytes + path.header);
    const h = path.links.length;
    let expect = sumP(path.links) + L / path.links[h - 1].rate;
    for (let i = 0; i < h - 1; i++) expect += (8 * m.CT_BYTES) / path.links[i].rate;
    const res = m.simulate(path);
    close(res.latency, expect, JSON.stringify(path.links));
    assert.ok(res.cutActive.every(Boolean));
  }
});

test("equal links, one packet: the plan's cut-through form L/R + sum P + (h - 1) header/R", () => {
  const path = { links: Array.from({ length: 4 }, () => ({ rate: 1e9, length: 100 })), cut: [true, true, true], bytes: 1500, packets: 1, header: 0, ctBytes: 6 };
  // A 1500-byte frame at 1 Gbit/s: 12 µs per store-and-forward hop, 48 ns per cut-through hop.
  close(m.simulate(path).latency, 12e-6 + 4 * 0.5e-6 + 3 * 48e-9, "cut-through");
  close(m.simulate({ ...path, cut: [false, false, false] }).latency, 4 * 12e-6 + 4 * 0.5e-6, "store-and-forward");
});

test("a cut-through switch before a faster link stores and forwards", () => {
  const path = { links: [{ rate: 100e6, length: 10 }, { rate: 1e9, length: 10 }], cut: [true], bytes: 1500, packets: 1, header: 0, ctBytes: 6 };
  const res = m.simulate(path);
  assert.deepEqual(res.cutActive, [false]);
  close(res.latency, m.simulate({ ...path, cut: [false] }).latency, "fallback");
});

test("properties on random mixed paths: bounds, causality and the breakdown", () => {
  const r = rnd(5);
  for (let n = 0; n < 400; n++) {
    const path = randomPath(r, { h: 1 + Math.floor(r() * 6), k: 1 + Math.floor(r() * 60), header: 58 });
    path.cut = path.cut.map(() => r() < 0.5);
    const res = m.simulate(path);
    const bits = res.sizes.reduce((a, b) => a + b, 0);
    assert.equal(bits, 8 * (path.bytes + res.sizes.length * path.header));
    // No path beats propagation plus all bits through the slowest link.
    assert.ok(res.store >= -1e-12, `store ${res.store}`);
    close(res.propagation + res.bottleneck + res.store, res.latency, "breakdown");
    for (let i = 0; i < res.tx.length; i++) {
      for (let p = 0; p < res.tx[i].length; p++) {
        const t = res.tx[i][p];
        if (p > 0) assert.ok(t.start >= res.tx[i][p - 1].end - 1e-15, "one packet at a time");
        if (i > 0) {
          const up = res.tx[i - 1][p];
          const P = path.links[i - 1].length / m.SPEED;
          // A bit is never sent before it has arrived.
          assert.ok(t.start >= up.start + P - 1e-15);
          assert.ok(t.end >= up.end + P - 1e-12, "transmission never outruns reception");
        }
      }
    }
    // Store-and-forward everywhere is never faster than the same path with cut-through allowed.
    const sf = m.simulate({ ...path, cut: path.cut.map(() => false) }).latency;
    assert.ok(res.latency <= sf + 1e-12);
  }
});

test("edits: add a hop, remove a switch with its outgoing link", () => {
  let p = m.clonePath(m.DEFAULT_PATH);
  p = m.addHop(p);
  assert.equal(p.links.length, 4);
  assert.equal(p.cut.length, 3);
  p = m.removeSwitch(p, 0);
  assert.equal(p.links.length, 3);
  assert.deepEqual(p.links[1], m.DEFAULT_PATH.links[2]);
  for (let i = 0; i < 10; i++) p = m.addHop(p);
  assert.equal(p.links.length, m.MAX_LINKS);
});

test("render returns the finished figure with its controls disabled", async () => {
  const { render, rowLayout } = await load("components/hop-pipeline/render.ts");
  const html = render({});
  assert.match(html, /^<figure class="hop-pipeline" data-packets="8">/);
  assert.equal((html.match(/<polygon /g) ?? []).length, 8 * 3);
  const controls = html.match(/<(button|input|select)\b[^>]*>/g);
  assert.ok(controls.length >= 10);
  for (const c of controls) assert.match(c, /\sdisabled/, c);
  assert.match(html, /Last bit arrives after <strong>87\.0 ms<\/strong>/);
  const { height } = rowLayout(m.DEFAULT_PATH);
  assert.ok(html.includes(`style="height:${height}px"`));
  assert.match(render({ packets: 1 }), /data-packets="1"/);
});
