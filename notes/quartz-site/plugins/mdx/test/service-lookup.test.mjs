// Checks the Service lookup figure against three independent references:
//  - walks computed by a separate Python interpreter of the same captured rules
//    (content/systems/kubernetes/networking-experiments/figure_data.py), for every
//    Service and every endpoint choice, plus a packet that matches no Service;
//  - the kernel's own trace of real connections ("nft monitor trace"), in iptables
//    and nftables mode, recorded by trace.sh;
//  - the measurements: endpoint counts of real connections and the summary of
//    results.jsonl that the figure quotes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(readFileSync(path.join(here, "service-lookup.fixture.json"), "utf8"));
const model = await load("components/service-lookup/model.ts");
const view = await load("components/service-lookup/render.ts");
const { DATA } = await load("components/service-lookup/data.ts");
const chains = model.parseRules(DATA.lines);

// statistic outcomes as 31-bit draws: 0 always matches, 0x7fffffff never does
const draws = (outcomes) => {
  const q = outcomes.map((o) => (o ? 0 : 0x7fffffff));
  return () => {
    assert.ok(q.length > 0, "model asked for more statistic draws than the reference");
    return q.shift();
  };
};

test("iptables walks match the Python reference for every Service and endpoint", () => {
  assert.ok(fx.walks.length >= DATA.services.length + 1);
  for (const w of fx.walks) {
    const got = model.walk(chains, "OUTPUT", w.pkt, draws(w.outcomes), DATA.local);
    assert.deepEqual(got.steps.map((s) => [s.chain, s.index, s.matched]), w.trace, `${w.service} ${JSON.stringify(w.outcomes)}`);
    assert.deepEqual(got.path, w.path);
    assert.equal(got.dnat ?? null, w.dnat);
    assert.equal(got.marked, w.marked);
    assert.equal(got.evaluated, w.evaluated);
  }
});

test("a packet to no Service walks the whole KUBE-SERVICES chain and is not translated", () => {
  const miss = fx.walks.find((w) => w.service === null);
  const n = chains["KUBE-SERVICES"].length;
  const got = model.walk(chains, "OUTPUT", miss.pkt, draws([]), DATA.local);
  assert.equal(got.steps.filter((s) => s.chain === "KUBE-SERVICES").length, n);
  assert.equal(got.dnat, undefined);
});

test("the KUBE-SERVICES position of a Service is the number of rules evaluated there", () => {
  DATA.services.forEach((s, i) => {
    const got = model.walk(chains, "OUTPUT", view.packetFor(i), () => 0, DATA.local);
    assert.equal(got.steps.filter((x) => x.chain === "KUBE-SERVICES").length, i + 1, s.name);
  });
});

const jumpsOf = (events, table) => events.filter((e) => e[0] === table && !e[1].includes("POSTROUTING") && /^(jump|goto) /.test(e[2])).map((e) => e[2].split(" ")[1]);

test("iptables walks follow the kernel's trace of real connections", () => {
  const keys = Object.keys(fx.kernelTraces).filter((k) => k.startsWith("iptables"));
  assert.ok(keys.length >= 1, "no iptables kernel trace in the fixture");
  const i = DATA.services.findIndex((s) => s.ip === fx.distIP);
  for (const k of keys) {
    const t = fx.kernelTraces[k];
    const svc = chains[DATA.services[i].chain];
    const seps = svc.filter((r) => r.target.startsWith("KUBE-SEP"));
    const pick = seps.findIndex((r) => chains[r.target].some((x) => x.target === "DNAT" && x.targetArgs.includes(t.endpoint + ":")));
    assert.ok(pick >= 0, `endpoint ${t.endpoint} not in the rules`);
    const outcomes = [...Array(pick).fill(false), ...(pick < seps.length - 1 ? [true] : [])];
    const got = model.walk(chains, "OUTPUT", view.packetFor(i), draws(outcomes), DATA.local);
    const modelJumps = got.path.slice(1);
    assert.deepEqual(jumpsOf(t.events, "nat"), modelJumps, k);
    assert.equal(got.dnat.split(":")[0], t.endpoint);
  }
});

test("nftables walks follow the kernel's trace of real connections", () => {
  const keys = Object.keys(fx.kernelTraces).filter((k) => k.startsWith("nftables"));
  assert.ok(keys.length >= 1, "no nftables kernel trace in the fixture");
  const i = DATA.services.findIndex((s) => s.ip === fx.distIP);
  for (const k of keys) {
    const t = fx.kernelTraces[k];
    const got = model.walkNft(DATA.nft, view.packetFor(i), () => 0);
    const modelChains = [...new Set(got.steps.map((s) => s.chain))];
    const kernelChains = [...new Set(t.events.filter((e) => e[0] === "kube-proxy" && /^nat-output$|^services$|^service-/.test(e[1])).map((e) => e[1]))];
    assert.deepEqual(kernelChains, modelChains, k);
    const rule = DATA.nft.serviceChains[modelChains[2]][0];
    assert.ok(rule.includes(`${t.endpoint} . 8080`), `${t.endpoint} not among ${rule}`);
  }
});

test("each endpoint of the cascade is chosen with probability 1/n after quantization", () => {
  const c = model.cascade(DATA.dist.probs);
  const n = DATA.dist.probs.length;
  assert.ok(Math.abs(c.chosen.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  for (const p of c.chosen) assert.ok(Math.abs(p - 1 / n) < 1e-9, String(p));
  assert.ok(Math.abs(c.expectedEvaluated - (n + 1) / 2) < 1e-9);
  // the thresholds are round(2^31 / k) for k = n, n-1, ..., 2
  DATA.dist.probs.slice(0, -1).forEach((p, k) => assert.equal(model.threshold(p), Math.round(0x80000000 / (n - k))));
});

// chi-square statistic against a uniform split, and the 0.1% critical value for 4 degrees of freedom
const chi2 = (counts) => {
  const tot = counts.reduce((a, b) => a + b, 0), e = tot / counts.length;
  return counts.reduce((a, c) => a + ((c - e) * (c - e)) / e, 0);
};

test("measured endpoint counts are consistent with a uniform choice", () => {
  assert.equal(DATA.dist.probs.length, 5);
  const crit = 18.47;
  for (const mode of ["iptables", "nftables"]) {
    const m = DATA.dist.measured[mode];
    assert.equal(m.reduce((a, b) => a + b, 0), DATA.dist.connsPerRun * DATA.dist.runs);
    assert.ok(chi2(m) < crit, `${mode} ${m}`);
  }
});

test("one long connection passes the NAT rules once", () => {
  for (const h of DATA.dist.hold) {
    assert.equal(h.svc_rule_packets_delta[0], 1);
    assert.equal(h.svc_rule_packets_delta.reduce((a, b) => a + b, 0), 2);
    assert.equal(h.conntrack_entries_delta, 1);
  }
});

test("the quoted scale summary matches results.jsonl", () => {
  const rows = readFileSync(path.join(here, "../../../../content/systems/kubernetes/networking-experiments/results.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const med = (v) => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  for (const mode of ["iptables", "nftables"]) {
    for (const [n, v] of Object.entries(DATA.scale[mode])) {
      const rs = rows.filter((r) => r.mode === mode && r.N === Number(n));
      assert.equal(rs.length, v.runs);
      assert.ok(Math.abs(med(rs.map((r) => r.lat_last.p50)) - v.last_us[0]) < 0.006);
      assert.ok(Math.abs(med(rs.map((r) => r.first_sync_ms)) - v.sync_ms[0]) < 0.006);
    }
  }
});

test("the per-Service counts are the KUBE-SERVICES position plus the walk's fixed rules", () => {
  // OUTPUT (1) -> KUBE-SERVICES (position i + 1) -> KUBE-SVC masquerade check, which matches for the
  // node's address and jumps to KUBE-MARK-MASQ (1 + 1) -> the cascade (1 to n rules) -> KUBE-SEP (2)
  DATA.services.forEach((svc, i) => {
    const c = view.ruleCounts(i);
    const n = chains[svc.chain].filter((r) => r.target.startsWith("KUBE-SEP")).length;
    assert.equal(c.fewest, 1 + (i + 1) + 2 + 1 + 2, svc.name);
    assert.equal(c.most, 1 + (i + 1) + 2 + n + 2, svc.name);
    assert.equal(c.nft, 4);
    assert.equal(c.lookups, n > 1 ? 3 : 2);
  });
});

test("both presets render the finished static figure", () => {
  const walkHtml = view.render({ preset: "walk" });
  const cascadeHtml = view.render({ preset: "cascade" });
  for (const html of [walkHtml, cascadeHtml]) {
    assert.ok(!/undefined|NaN/.test(html));
    assert.ok(!/<(button|select|input)\b/.test(html), "a static figure has no controls");
    assert.equal((html.match(/<figure/g) || []).length, 1);
  }
  // one row per Service, in KUBE-SERVICES order, plus the header row
  assert.equal((walkHtml.match(/class="svl-crow/g) || []).length, DATA.services.length);
  const names = [...walkHtml.matchAll(/<span class="svl-n">\d+<\/span>([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(names, DATA.services.map((s) => s.name));
  // the full walk lists every rule evaluated, collapsed runs counted
  const s = view.stateFrom({ preset: "walk" });
  const w = view.walkFor(s);
  const listed = (walkHtml.match(/class="svl-rule /g) || []).length;
  const skipped = [...walkHtml.matchAll(/(\d+) more rules? evaluated/g)].reduce((a, m) => a + Number(m[1]), 0);
  const nftRules = view.nftHtml(s).match(/class="svl-rule /g).length;
  assert.equal(listed + skipped - nftRules, w.evaluated);
  // the cascade has one row per endpoint, and every row picks the same share
  assert.equal((cascadeHtml.match(/<tr>/g) || []).length, DATA.dist.probs.length + 1);
  const picked = [...cascadeHtml.matchAll(/svl-b-chosen" style="width:([\d.]+)%/g)].map((m) => Number(m[1]));
  assert.deepEqual(picked, Array(DATA.dist.probs.length).fill(20));
  for (let i = 0; i < DATA.services.length; i++) {
    const st = { preset: "walk", service: i, seed: 3 };
    assert.ok(!/undefined|NaN/.test(view.iptablesHtml(st) + view.nftHtml(st) + view.walkReadout(st) + view.countsHtml(st)));
  }
});
