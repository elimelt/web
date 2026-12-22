// Checks the uid_map figure's model against runs on Linux 6.18 recorded by
// uidmap_record.py beside the namespaces note (107 maps, each written by the
// unprivileged creator or by root, with stat, open(O_WRONLY) and chown(0)
// on six files inside the namespace); against a brute-force check of the
// one-to-one rule on small random maps; and checks that translation is a
// bijection on the mapped ranges and that render() returns the finished,
// disabled figure.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/uid-map-bands/model.ts");
const r = await load("components/uid-map-bands/render.ts");
const { mulberry32 } = await load("shared/random.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const rec = JSON.parse(
  readFileSync(path.join(here, "../../../../content/systems/security/namespaces-and-containers-experiments/uidmap.json"), "utf8"),
);

const raw = (lines) => lines.map((l) => l.map(String));
const key = (lines) => lines.map((l) => `${l.inside ?? l[0]} ${l.outside ?? l[1]} ${l.count ?? l[2]}`).sort().join("|");

test("the recording covers successes, both errnos and both writers", () => {
  assert.ok(rec.kernel.startsWith("6.18"));
  assert.ok(rec.cases.length >= 100);
  const kinds = new Set(rec.cases.map((c) => `${c.writer}:${c.uid_map}`));
  for (const k of ["self:ok", "root:ok", "self:EPERM", "root:EINVAL", "self:EINVAL"]) assert.ok(kinds.has(k), k);
});

test("the files match the recorder's", () => {
  assert.deepEqual(
    rec.files,
    m.FILES.map((f) => ({ name: f.name, owner: f.owner, mode: f.mode })),
  );
  assert.equal(rec.creator, m.CREATOR);
});

test("map_write's verdict and the installed map match every recorded write", () => {
  for (const c of rec.cases) {
    if (c.lines === null) continue;
    const v = m.validate(raw(c.lines), c.writer);
    const want = c.uid_map;
    assert.equal(v.ok ? "ok" : v.errno, want, `${c.writer} ${JSON.stringify(c.lines)}`);
    assert.equal(c.gid_map, want, "gid_map gets the same verdict");
    assert.equal(key(v.ok ? v.map : []), key(c.installed), JSON.stringify(c.lines));
  }
});

test("stat, open(O_WRONLY), chown(0) and file creation match every recorded run", () => {
  for (const c of rec.cases) {
    const v = c.lines === null ? { ok: false } : m.validate(raw(c.lines), c.writer);
    const map = v.ok ? v.map : [];
    const s = m.subject(map);
    const label = `${c.writer} ${JSON.stringify(c.lines)}`;
    assert.equal(s.root, c.became_root, label);
    assert.equal(s.inside, c.uid_inside, label);
    m.FILES.forEach((f, i) => {
      const a = m.access(map, f);
      const got = c.files[i];
      assert.equal(a.inside, got.inside, `${label} ${f.name} stat`);
      assert.equal(a.write, got.write, `${label} ${f.name} write`);
      assert.equal(a.chown, got.chown, `${label} ${f.name} chown`);
      assert.equal(a.outsideAfter, got.outside_after, `${label} ${f.name} owner after`);
    });
    const n = m.created(map);
    assert.equal(n.inside, c.new_inside, label);
    assert.equal(n.outside, c.new_outside, label);
  }
});

test("a privileged write succeeds exactly when brute force finds the map one-to-one", () => {
  const rand = mulberry32(29);
  const int = (n) => Math.floor(rand() * n);
  for (let t = 0; t < 3000; t++) {
    const lines = Array.from({ length: 1 + int(4) }, () => [int(60), int(60), int(12)]);
    const ins = new Set();
    const outs = new Set();
    let ok = true;
    for (const [a, b, n] of lines) {
      if (n === 0) ok = false;
      for (let k = 0; k < n; k++) {
        if (ins.has(a + k) || outs.has(b + k)) ok = false;
        ins.add(a + k);
        outs.add(b + k);
      }
    }
    const v = m.validate(raw(lines), "root");
    assert.equal(v.ok, ok, JSON.stringify(lines));
    if (!ok) assert.equal(v.errno, "EINVAL");
  }
});

test("translation is a bijection between the mapped ranges", () => {
  const rand = mulberry32(7);
  let checked = 0;
  for (let t = 0; t < 2000; t++) {
    const lines = Array.from({ length: 1 + Math.floor(rand() * 5) }, () => [
      Math.floor(rand() * 2 ** 20),
      Math.floor(rand() * 2 ** 31),
      1 + Math.floor(rand() * 70000),
    ]);
    const v = m.validate(raw(lines), "root");
    if (!v.ok) continue;
    checked++;
    const seen = new Map();
    for (const e of v.map) {
      for (const x of [e.inside, e.inside + e.count - 1, e.inside + Math.floor(rand() * e.count)]) {
        const k = m.down(v.map, x);
        assert.notEqual(k, null);
        assert.equal(m.up(v.map, k), x);
        if (seen.has(k)) assert.equal(seen.get(k), x, "two inside IDs share a kuid");
        seen.set(k, x);
      }
    }
    // IDs outside every range have no mapping, and stat shows them as 65534.
    for (let i = 0; i < 20; i++) {
      const k = Math.floor(rand() * 2 ** 32 - 1);
      const inside = m.up(v.map, k);
      if (inside === null) assert.equal(m.shown(v.map, k), m.OVERFLOW);
      else assert.equal(m.down(v.map, inside), k);
    }
  }
  assert.ok(checked > 500);
});

test("the unprivileged writer's single allowed form", () => {
  assert.equal(m.validate([["0", "1000", "1"]], "self").ok, true);
  assert.equal(m.validate([["4242", "1000", "1"]], "self").ok, true);
  assert.equal(m.validate([["0", "1000", "1"], ["1", "1001", "1"]], "self").problem.reason, "lines");
  assert.equal(m.validate([["0", "999", "1"]], "self").problem.reason, "id");
  assert.equal(m.validate([["0", "x", "1"]], "root").problem.kind, "parse");
  assert.equal(m.validate([], "root").problem.kind, "empty");
});

test("the axis scale is monotone and fills the axis", () => {
  const rand = mulberry32(3);
  for (let t = 0; t < 200; t++) {
    const vals = Array.from({ length: 2 + Math.floor(rand() * 10) }, () => Math.floor(rand() * 2 ** 32));
    const { pts, y } = r.axisScale(vals, 10, 300);
    assert.ok(Math.abs(y(pts[0]) - 10) < 1e-9);
    assert.ok(Math.abs(y(pts[pts.length - 1]) - 300) < 1e-6);
    for (let i = 1; i < pts.length; i++) assert.ok(y(pts[i]) > y(pts[i - 1]));
  }
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="uid-map-bands" data-preset="rootless">/);
  assert.match(html, /<svg class="umb-svg"/);
  assert.match(html, /write\(uid_map\) succeeds/);
  const controls = html.match(/<(input|button|select)\b[^>]*>/g);
  assert.equal(controls.length, 2 * 3 + 2 + 1 + 2); // fields, remove, add, preset and writer
  for (const c of controls) assert.match(c, /\sdisabled/, c);
  assert.equal((html.match(/<tr data-row=/g) ?? []).length, m.FILES.length);
  assert.match(html, /<figcaption>/);
  const un = r.render({ preset: "unprivileged" });
  assert.match(un, /data-preset="unprivileged"/);
  assert.match(un, /value="self" selected/);
  assert.match(r.render({ preset: "nope" }), /data-preset="rootless"/);
  // The default map: notes is root's own file inside; /root/key stays unmapped.
  assert.match(html, /<td class="umb-ov">65534<\/td><td data-res="EACCES">EACCES<\/td><td data-res="EPERM">EPERM<\/td>/);
});

test("a rejected write leaves the map empty in the figure", () => {
  const s = { ...r.initialState("rootless"), writer: "self" };
  const a = r.analyze(s);
  assert.equal(a.verdict.ok, false);
  assert.equal(a.verdict.errno, "EPERM");
  assert.deepEqual(a.map, []);
  assert.equal(a.drawn.length, 2);
  assert.match(r.status(s, a), /fails with EPERM/);
});
