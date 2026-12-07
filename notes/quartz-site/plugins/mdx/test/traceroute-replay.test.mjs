// Checks the traceroute replay against an independent Python decoder
// (content/systems/networks/3-network/ICMP-experiments/figure_reference.py,
// which writes figure_fixtures.json from the same captured packets), plus
// properties any capture of this path must have, and the markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/traceroute-replay/model.ts");
const r = await load("components/traceroute-replay/render.ts");
const dir = new URL("../../../../content/systems/networks/3-network/ICMP-experiments/", import.meta.url);
const fixtures = JSON.parse(readFileSync(new URL("figure_fixtures.json", dir), "utf8"));
const capture = JSON.parse(readFileSync(new URL("figure.json", dir), "utf8"));

const strip = (d) => {
  const { sport, dport, ...rest } = d;
  return rest;
};

test("every packet decodes as the Python reference decodes it", () => {
  for (const p of m.PRESETS) {
    const run = m.replay(capture[p]);
    assert.equal(run.decoded.length, fixtures[p].decoded.length, p);
    run.decoded.forEach((d, i) => {
      const want = { ...fixtures[p].decoded[i] };
      const got = strip(d);
      if (!("mtu" in want)) delete got.mtu;
      assert.deepEqual(got, want, `${p} packet ${i}`);
    });
  }
});

test("probes pair with the same replies, and the inferences agree", () => {
  for (const p of m.PRESETS) {
    const run = m.replay(capture[p]);
    assert.deepEqual(run.steps, fixtures[p].steps, `${p} steps`);
    assert.deepEqual(run.hops, fixtures[p].hops, `${p} hops`);
    assert.equal(run.reached, fixtures[p].reached, `${p} reached`);
    assert.deepEqual(run.pmtu, fixtures[p].pmtu, `${p} pmtu`);
  }
});

test("the capture shows what the note says", () => {
  const udp = m.replay(capture.udp);
  // three probes per TTL, one router per TTL, destination at TTL 4
  assert.deepEqual(udp.hops.map(([t, ps]) => [t, ps.length, new Set(ps.map((x) => x[0])).size]), [[1, 3, 1], [2, 3, 1], [3, 3, 1], [4, 3, 1]]);
  assert.deepEqual(udp.hops.map(([, ps]) => ps[0][0]), ["10.0.1.254", "10.0.12.2", "10.0.23.3", "10.0.3.1"]);
  for (const s of udp.steps) {
    const pr = udp.decoded[s.probe];
    const rp = udp.decoded[s.reply];
    assert.ok(pr.dport >= 33434 && pr.dport < 33434 + 12);
    assert.ok(rp.ip_ok && rp.icmp_ok);
    // the reply quotes the whole 60-byte probe, as it arrived (TTL 1)
    assert.equal(rp.quoted.bytes, 60);
    assert.equal(rp.quoted.ttl, 1);
    assert.equal(rp.type, pr.ttl < 4 ? 11 : 3);
  }
  const icmp = m.replay(capture.icmp);
  assert.ok(icmp.reached);
  assert.equal(icmp.decoded[icmp.steps.at(-1).reply].type, 0);
  const pm = m.replay(capture.pmtud);
  const fn = pm.decoded[pm.steps[0].reply];
  assert.deepEqual([fn.type, fn.code, fn.mtu, fn.src, fn.len], [3, 4, 1400, "10.0.12.2", 576]);
  assert.deepEqual(pm.pmtu, [1400, 1400]);
  assert.equal(pm.decoded[pm.steps[1].probe].len, 1400);
  // the byte strip adds up to the reply's length
  const parts = m.layout(capture.pmtud[pm.steps[0].reply]);
  assert.equal(parts.reduce((a, [, n]) => a + n, 0), 576);
});

test("checksum check rejects a corrupted reply", () => {
  const p = capture.udp[1];
  const b = m.bytes(p.hex);
  assert.ok(m.checksumOk(b.subarray(20)));
  b[40] ^= 1;
  assert.ok(!m.checksumOk(b.subarray(20)));
});

test("markup renders every preset and every step", () => {
  for (const preset of ["udp", "pmtud"]) {
    const html = r.render({ preset });
    assert.match(html, /<figure class="trr"/);
    assert.match(html, /disabled/);
    assert.equal(html.includes('name="mode-icmp"'), preset === "udp");
    const s = r.initialState({ preset });
    for (const mode of preset === "pmtud" ? ["pmtud"] : ["udp", "icmp"]) {
      r.setMode(s, mode);
      for (let k = 0; k < s.run.steps.length; k++) {
        s.step = k;
        for (const f of [r.diagram, r.decodePanel, r.inferPanel, r.narration]) {
          const out = f(s);
          assert.ok(out.length > 0);
          assert.ok(!/undefined|NaN/.test(out), `${mode} step ${k}: ${out}`);
        }
      }
    }
  }
  const s = r.initialState({ preset: "udp" });
  s.step = s.run.steps.length - 1;
  const out = r.inferPanel(s);
  assert.match(out, / 4 {2}10\.0\.3\.1 {2}/);
  assert.equal((out.match(/ ms/g) || []).length, 12);
});
