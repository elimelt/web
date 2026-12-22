// Checks the cache-tier model against an independent Python simulator
// (CDNs-cache-control-tiers/simulate.py beside the CDN note) on the same
// generated trace for 13 headers, with and without proxies; against the closed
// form for one client requesting one object every T seconds; and checks that
// private and no-store leave every shared cache empty.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/cache-control-tiers/model.ts");
const r = await load("components/cache-control-tiers/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fx = JSON.parse(
  readFileSync(path.join(here, "../../../../content/systems/networks/5-application/CDNs-cache-control-tiers/fixtures.json"), "utf8"),
);
const reqs = m.trace();

test("the trace matches the Python port of the generator", () => {
  assert.equal(reqs.length, 4000);
  fx.trace_head.forEach(([t, c, o], i) => {
    assert.ok(Math.abs(reqs[i].t - t) < 1e-9);
    assert.equal(reqs[i].client, c);
    assert.equal(reqs[i].object, o);
  });
});

test("every tier's counts match the Python simulator", () => {
  for (const c of fx.cases) {
    const got = m.simulate(c.header, reqs, { https: c.https, proxies: m.SPEC.proxies, rtt: m.RTT });
    const want = c.result;
    const what = `${c.header} https=${c.https}`;
    assert.deepEqual(got.browser, want.browser, what);
    assert.deepEqual(got.edge, want.edge, what);
    assert.deepEqual(got.origin, want.origin, what);
    if (!c.https) assert.deepEqual(got.proxy, want.proxy, what);
    assert.ok(Math.abs(got.ttfb - want.ttfb) < 1e-9, what);
  }
});

test("one object requested every T seconds is fetched once per ceil(maxAge / T) requests", () => {
  for (const p of fx.periodic) {
    const reqs1 = Array.from({ length: 200 }, (_, k) => ({ t: k * p.period, client: 0, object: 0 }));
    const got = m.simulate(`max-age=${p.maxAge}`, reqs1);
    const k = Math.ceil(p.maxAge / p.period);
    const windows = Math.ceil(200 / k);
    // The first request misses; each later window starts with a revalidation.
    assert.equal(got.browser.misses, 1);
    assert.equal(got.browser.revalidated, windows - 1);
    assert.equal(got.browser.hits, 200 - windows);
    assert.deepEqual(got.browser, p.result.browser);
  }
});

test("private and no-store give shared caches no hits; s-maxage reaches only shared caches", () => {
  for (const h of ["private, max-age=600", "no-store", "private"]) {
    const got = m.simulate(h, reqs);
    assert.equal(got.proxy.hits + got.proxy.revalidated + got.edge.hits + got.edge.revalidated, 0, h);
  }
  assert.equal(m.simulate("no-store", reqs).browser.hits, 0);
  const s = m.simulate("s-maxage=86400", reqs);
  assert.equal(s.browser.hits, 0);
  assert.ok(s.edge.hits > 0);
  assert.equal(m.policy(m.parse("max-age=60, s-maxage=86400"), "edge").lifetime, 86400);
  assert.equal(m.policy(m.parse("max-age=60, s-maxage=86400"), "browser").lifetime, 60);
  assert.deepEqual(m.parse("Max-Age=5, foo").ignored, ["foo"]);
});

test("render draws the finished figure with every control disabled", () => {
  const html = r.render({});
  assert.match(html, /<figure class="cache-control-tiers"/);
  assert.ok(!/<(select|button|input)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
  assert.match(html, /value="max-age=60, s-maxage=86400"/);
});
