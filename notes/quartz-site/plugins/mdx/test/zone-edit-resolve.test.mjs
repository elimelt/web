// Checks the zone servers and iterative resolver against an independent
// Python resolver (DNS-zone-edit-resolve/resolver.py beside the DNS note):
// 166 queries over the default zones and four named breakages, a CNAME loop,
// and 600 queries over randomly edited zones. The result code, the answer
// records and every query sent (depth, server address, outcome) must match.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/zone-edit-resolve/model.ts");
const r = await load("components/zone-edit-resolve/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const cases = JSON.parse(
  readFileSync(path.join(here, "../../../../content/systems/networks/5-application/DNS-zone-edit-resolve/fixtures.json"), "utf8"),
);

const toZones = (zs) =>
  Object.entries(zs).map(([origin, [name, addr, recs]]) => ({
    origin,
    server: { name, addr },
    records: recs.map(([n, type, data]) => ({ name: n, type, data })),
  }));

test("the Python zones are the figure's zones", () => {
  const def = cases.find((c) => c.label === "default").zones;
  assert.deepEqual(toZones(def), m.defaultZones());
});

test("every query matches the Python resolver", () => {
  const seen = new Set();
  for (const c of cases) {
    const res = m.resolve(toZones(c.zones), c.qname, c.qtype);
    const what = `${c.label}: ${c.qname} ${c.qtype} ${JSON.stringify(c.zones)}`;
    assert.equal(res.rcode, c.rcode, what);
    assert.deepEqual(res.answer.map((x) => [x.name, x.type, x.data]), c.answer.map(([n, t, d]) => [m.fqdn(n), t, d]), what);
    assert.deepEqual(res.steps.map((s) => [s.depth, s.addr, s.kind]), c.log, what);
    seen.add(c.rcode);
    for (const s of res.steps) seen.add(s.kind);
  }
  for (const k of ["NOERROR", "NODATA", "NXDOMAIN", "SERVFAIL", "referral", "answer", "cname", "nodata", "nxdomain", "lame", "timeout", "loop"]) assert.ok(seen.has(k), k);
});

test("the named breakages fail as the note describes", () => {
  const z = m.defaultZones();
  assert.equal(m.resolve(z, "www.example.com", "A").rcode, "NOERROR");
  const noGlue = m.defaultZones();
  noGlue[1].records.splice(2, 1);
  const res = m.resolve(noGlue, "www.example.com", "A");
  assert.equal(res.rcode, "SERVFAIL");
  assert.match(res.reason, /glue/);
  assert.equal(m.resolve(z, "nope.example.com", "A").rcode, "NXDOMAIN");
  assert.equal(m.resolve(z, "mail.example.com", "MX").rcode, "NODATA");
});

test("render draws the finished figure with every control disabled", () => {
  const html = r.render({});
  assert.match(html, /<figure class="zone-edit-resolve"/);
  assert.ok(!/<(select|button|input)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
  assert.match(html, /192\.0\.2\.10/);
  assert.equal((html.match(/class="zer-zone"/g) || []).length, 3);
});
