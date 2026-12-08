// Checks the dns-resolve model against an independent run: the experiments
// directory's resolver.py sent the same lookups as real DNS messages over UDP
// to dnspython-backed authoritative servers loaded from the zone files, and
// recorded every query, response and cache state (dns-resolve.fixture.json,
// written by run_scenarios.py).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/dns-resolve/model.ts");
const r = await load("components/dns-resolve/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./dns-resolve.fixture.json", import.meta.url)));

test("the model's zones are the zone files the servers loaded", () => {
  const mine = m.ZONES.flatMap((z) => z.records.map((x) => ({ zone: z.origin, server: z.server, name: x.name, ttl: x.ttl, type: x.type, data: x.data })));
  const key = (x) => `${x.zone}|${x.name}|${x.type}|${x.data}`;
  const theirs = new Map(fixture.zones.map((x) => [key(x), x]));
  assert.equal(mine.length, fixture.zones.length);
  for (const x of mine) assert.deepEqual(x, theirs.get(key(x)), key(x));
});

test("the scenarios are the ones the reference ran", () => {
  for (const [k, sc] of Object.entries(fixture.scenarios)) {
    const s = m.SCENARIOS[k];
    assert.deepEqual(s.lookups, sc.spec.lookups);
    assert.deepEqual(s.search, sc.spec.search ?? []);
    assert.equal(s.ndots, sc.spec.ndots ?? 1);
  }
});

/** The model's events for one lookup, in the reference's shape. */
function eventsOf(run, li) {
  return run.frames
    .filter((f) => f.lookup === li && f.event)
    .map((f) => {
      const e = f.event;
      if (e.kind === "hit") {
        const rec = e.entry.kind === "neg" ? e.entry.value : `${e.entry.kind} ${e.entry.value}`;
        return { kind: "hit", name: e.name, record: rec, try: f.tryName };
      }
      const out = { kind: "query", zone: e.zone, server: e.server, name: e.name, response: e.response.kind, try: f.tryName };
      if (e.response.kind === "referral") Object.assign(out, { child: e.response.child, ns: e.response.ns, glue: e.response.glue, ttl: e.response.ttl });
      else if (e.response.kind === "answer") out.records = e.response.records.map((x) => ({ name: x.name, type: x.type, data: x.data, ttl: x.ttl }));
      else out.ttl = e.response.ttl;
      return out;
    });
}

for (const [k, sc] of Object.entries(fixture.scenarios))
  for (const [mode, ref] of Object.entries(sc.modes))
    test(`${k}, ${mode}: every query, response and cache state matches the UDP run`, () => {
      const run = m.simulate(m.SCENARIOS[k], mode);
      assert.equal(run.queries, ref.queries);
      assert.equal(run.nxdomain, ref.nxdomain);
      ref.lookups.forEach((lk, li) => {
        assert.deepEqual(eventsOf(run, li), lk.events, `lookup ${li}`);
        const end = run.frames[m.lookupEnd(run, li)];
        assert.deepEqual(end.result ?? null, lk.result, `result ${li}`);
        const cache = end.cache.map((e) => {
          const [kind, name] = e.key.split(" ");
          const value = e.kind === "NS" ? e.value.split(" ") : e.value;
          return { key: [kind, name], left: e.expires - end.t, value };
        });
        const refCache = lk.cache_after.map((c) => ({ ...c, value: c.value })).sort((a, b) => (a.key.join(" ") < b.key.join(" ") ? -1 : 1));
        assert.deepEqual(cache, refCache, `cache after ${li}`);
      });
    });

test("query counts fall as the cache keeps more", () => {
  for (const sc of Object.values(m.SCENARIOS)) {
    const [none, pos, full] = m.MODES.map((mode) => m.simulate(sc, mode).queries);
    assert.ok(none > pos && pos >= full);
  }
});

test("a stub search list is tried in glibc's order", () => {
  // Orders recorded by search_list.py for glibc 2.39.
  assert.deepEqual(m.candidates("printr", ["corp.example.com"], 1), ["printr.corp.example.com.", "printr."]);
  assert.deepEqual(m.candidates("www.example.com", ["corp.example.com"], 1), ["www.example.com.", "www.example.com.corp.example.com."]);
  assert.deepEqual(m.candidates("www.example.com", ["corp.example.com"], 5), ["www.example.com.corp.example.com.", "www.example.com."]);
  assert.deepEqual(m.candidates("www.example.com.", ["corp.example.com"], 5), ["www.example.com."]);
});

test("TTLs format compactly", () => {
  assert.equal(m.fmtTtl(172800), "2d 0h");
  assert.equal(m.fmtTtl(168800), "1d 22h");
  assert.equal(m.fmtTtl(3600), "1h 00m");
  assert.equal(m.fmtTtl(880), "14m 40s");
  assert.equal(m.fmtTtl(900), "15m");
  assert.equal(m.fmtTtl(40), "40s");
});

test("the totals the note quotes", () => {
  const q = (k, mode) => m.simulate(m.SCENARIOS[k], mode);
  assert.deepEqual(m.MODES.map((mode) => q("referrals", mode).queries), [30, 13, 13]);
  assert.deepEqual(m.MODES.map((mode) => q("negative", mode).queries), [43, 15, 11]);
  assert.deepEqual(m.MODES.map((mode) => q("negative", mode).nxdomain), [12, 12, 8]);
  const full = q("referrals", "full");
  const perLookup = [0, 1, 2, 3, 4, 5].map((li) => full.frames.filter((f) => f.lookup === li && f.event?.kind === "query").length);
  assert.deepEqual(perLookup, [6, 1, 3, 0, 1, 2]);
});

test("the build-time figure has every part, for both presets", () => {
  for (const preset of ["referrals", "negative"]) {
    const html = r.render({ preset });
    for (const p of ["head", "text", "plot", "cache-title", "cache", "count"]) assert.ok(html.includes(`data-part="${p}"`), p);
    for (const b of ["next", "lookup", "back", "reset"]) assert.ok(html.includes(`name="${b}"`), b);
    assert.ok(html.includes(`data-preset="${preset}"`));
    assert.ok(!/ id="/.test(html), "no page-global ids");
  }
});

test("query numbers fit inside their box and labels fit at both widths", () => {
  for (const width of [r.W, r.W_NARROW]) {
    const nodes = new Map(r.nodes(width).map((n) => [n.zone, n]));
    for (const n of nodes.values()) {
      // Rough widths: 0.62 em per character for the bold title, 0.58 em for 11px text.
      assert.ok(n.w - 6 >= 13 * 0.62 * "example.com".length, `title at ${width}`);
      assert.ok(n.w - 6 >= 11 * 0.58 * "cached, 1d 23h".length, `state at ${width}`);
    }
    for (const k of Object.keys(m.SCENARIOS))
      for (const mode of m.MODES)
        for (const f of m.simulate(m.SCENARIOS[k], mode).frames) {
          const per = {};
          for (const z of f.lookupQueries) per[z] = (per[z] ?? 0) + 1;
          for (const [z, c] of Object.entries(per)) {
            const n = nodes.get(z);
            const rightmost = r.chipX(n, c - 1) + r.CHIP_R;
            assert.ok(r.chipX(n, 0) - r.CHIP_R >= n.cx - n.w / 2 + 2, `${k} ${mode} ${z} first chip at ${width}`);
            assert.ok(rightmost <= n.cx + n.w / 2 - 2, `${k} ${mode} ${z} ${c} chips at ${width}`);
          }
        }
  }
});

test("query numbers on one server read in ascending order, left to right", () => {
  const run = m.simulate(m.SCENARIOS.negative, "full");
  const f = run.frames[m.lookupEnd(run, 2)];
  const svg = r.chart(f, r.W);
  const chips = [...svg.matchAll(/<circle cx="([\d.]+)" cy="168" r="9"\/><text[^>]*>(\d+)<\/text>/g)].map((x) => [Number(x[1]), Number(x[2])]);
  assert.ok(chips.length >= 2, "several queries to example.com in lookup 3");
  const byX = [...chips].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  assert.deepEqual(byX, [...byX].sort((a, b) => a - b));
});

test("the cache list marks every entry the lookup has used", () => {
  const run = m.simulate(m.SCENARIOS.referrals, "full");
  const html = r.cacheList(run.frames[m.lookupEnd(run, 3)], r.slots("referrals"));
  assert.match(html, /dr-entry dr-used"><span class="dr-name">www\.example\.com</);
  assert.match(html, /dr-entry dr-used"><span class="dr-name">www\.example\.net</);
  const neg = m.simulate(m.SCENARIOS.negative, "full");
  const end = neg.frames[m.lookupEnd(neg, 3)];
  assert.equal(end.lookupHits.length, 3);
  assert.equal((r.cacheList(end, r.slots("negative")).match(/dr-used/g) ?? []).length, 3);
});

test("the cache list reserves a slot for every entry it will show", () => {
  for (const k of Object.keys(m.SCENARIOS)) {
    const n = r.slots(k);
    for (const mode of m.MODES)
      for (const f of m.simulate(m.SCENARIOS[k], mode).frames) {
        assert.ok(r.answers(f).length <= n);
        assert.equal((r.cacheList(f, n).match(/<li /g) ?? []).length, n);
      }
  }
});
