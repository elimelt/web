// Checks the openat access-path model against Linux 6.18 itself:
// access-path.fixture.json holds the 144 rows of
// overview-experiments/matrix.jsonl, the errno openat("/tmp/ap/d/f") returned
// for every setup ap.c builds (seccomp x caller x dir mode x file mode x
// Landlock x read/write).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/access-path/model.ts");
const r = await load("components/access-path/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./access-path.fixture.json", import.meta.url)));
const CALLER = { user: "user", "user+dac_read_search": "dac", root: "root" };
const NAME = { ok: "OK", EPERM: "EPERM", EACCES: "EACCES", ENOENT: "ENOENT" };
const setupOf = (row) => ({
  seccomp: row.seccomp === 1,
  caller: CALLER[row.caller],
  dir: row.dir,
  file: row.file,
  landlock: row.landlock === 1,
  access: row.access,
});

test("the model's errno equals the kernel's for all 144 recorded setups", () => {
  assert.equal(fixture.rows.length, 144);
  const seen = new Set();
  for (const row of fixture.rows) {
    const s = setupOf(row);
    const got = m.openat(s).errno;
    assert.equal(got, NAME[row.name], JSON.stringify(row));
    assert.equal(m.ERRNO_NUM[got], row.errno);
    seen.add(m.recordIndex(s));
  }
  // The rows cover every setup the controls can make, once each.
  assert.equal(seen.size, 144);
  assert.equal(m.allSetups().length, 144);
  assert.equal(r.RECORDED_COUNT, 144);
});

test("the recorded string in data.ts is the fixture, so the figure's kernel line is right", () => {
  for (const row of fixture.rows) assert.equal(m.recorded(setupOf(row)), NAME[row.name]);
});

test("stage structure: one deny at most, everything after it not reached, the deny names the errno's cause", () => {
  for (const s of m.allSetups()) {
    const o = m.openat(s);
    assert.equal(o.stages.length, 8);
    const i = o.stages.findIndex((x) => x.status === "deny");
    if (o.errno === "OK") assert.equal(i, -1);
    else {
      assert.ok(i >= 0);
      assert.ok(o.stages.slice(i + 1).every((x) => x.status === "skip"));
      assert.ok(o.stages.slice(0, i).every((x) => x.status === "pass"));
      const key = o.stages[i].key;
      if (o.errno === "EPERM") assert.equal(key, "seccomp");
      if (o.errno === "ENOENT") assert.equal(key, "lookup");
      if (o.errno === "EACCES") assert.match(key, /^(walk-|open$|landlock$)/);
    }
  }
});

test("generic_permission reasons follow fs/namei.c", () => {
  const user = m.cred("user"), dac = m.cred("dac"), root = m.cred("root");
  const d700 = { path: "/tmp/ap/d", name: "d", uid: 0, gid: 0, mode: 0o700, dir: true };
  const f600 = { path: "/tmp/ap/d/f", name: "f", uid: 0, gid: 0, mode: 0o600, dir: false };
  const f644 = { ...f600, mode: 0o644 };
  const tmp = { path: "/tmp", name: "tmp", uid: 0, gid: 0, mode: 0o1777, dir: true };
  assert.equal(m.genericPermission(user, d700, m.MAY_EXEC).why, "other bits --- lack x; no CAP_DAC_READ_SEARCH or CAP_DAC_OVERRIDE");
  assert.equal(m.genericPermission(dac, d700, m.MAY_EXEC).cap, m.CAP_DAC_READ_SEARCH);
  assert.equal(m.genericPermission(dac, f600, m.MAY_READ).cap, m.CAP_DAC_READ_SEARCH);
  assert.equal(m.genericPermission(dac, f644, m.MAY_WRITE).why, "other bits r-- lack w; CAP_DAC_READ_SEARCH covers reads only; no CAP_DAC_OVERRIDE");
  // Root passes as the owner here; no capability is consulted.
  const rw = m.genericPermission(root, f600, m.MAY_WRITE);
  assert.equal(rw.ok, true);
  assert.equal(rw.cls, "owner");
  assert.equal(rw.cap, 0);
  // The fast path: every class has x on /tmp.
  assert.equal(m.genericPermission(user, tmp, m.MAY_EXEC).cls, "all");
  // CAP_DAC_OVERRIDE grants exec on a file only when some x bit is set.
  const over = { fsuid: 1000, fsgid: 1000, caps: 1n << 1n };
  assert.equal(m.genericPermission(over, f600, m.MAY_EXEC).ok, false);
  assert.equal(m.genericPermission(over, { ...f600, mode: 0o610 }, m.MAY_EXEC).ok, true);
  assert.equal(m.modeString(0o1777, true), "drwxrwxrwt");
});

test("the cBPF filter denies only openat", () => {
  assert.equal(m.runFilter(m.FILTER, 257).action, 0x00050001);
  assert.deepEqual(m.runFilter(m.FILTER, 257).pcs, [0, 1, 2]);
  for (const nr of [0, 1, 2, 39, 256, 258, 437]) assert.equal(m.runFilter(m.FILTER, nr).action, 0x7fff0000);
});

test("Landlock walks from the file to / and allows only beneath the rule", () => {
  const L = m.LAYER;
  assert.deepEqual(m.landlockCheck(L, "/tmp/ap/d/f", m.LL_READ_FILE), { ok: false, visited: ["/tmp/ap/d/f", "/tmp/ap/d", "/tmp/ap", "/tmp", "/"] });
  assert.equal(m.landlockCheck(L, "/tmp/ap/other/g", m.LL_WRITE_FILE).ok, true);
  assert.equal(m.landlockCheck(L, "/tmp/ap/d/f", 1 << 0).ok, true); // EXECUTE is not handled
});

test("the presets show what their labels say", () => {
  const by = Object.fromEntries(m.PRESETS.map((p) => [p.key, m.openat(p.setup)]));
  assert.equal(by.read.errno, "OK");
  assert.equal(by.write.errno, "EACCES");
  assert.equal(by.search.errno, "EACCES");
  assert.equal(by.search.stages.find((x) => x.status === "deny").key, "walk-d");
  assert.equal(by["dac-read"].errno, "OK");
  assert.equal(by["dac-write"].stages.find((x) => x.status === "deny").key, "open");
  assert.equal(by.landlock.stages.find((x) => x.status === "deny").key, "landlock");
  assert.equal(by.seccomp.errno, "EPERM");
  for (const p of m.PRESETS) assert.equal(m.openat(p.setup).errno, m.recorded(p.setup), p.key);
});

test("render: markup for every preset, controls disabled, kernel line present, no em dashes", () => {
  for (const p of m.PRESETS) {
    const html = r.render({ preset: p.key });
    assert.match(html, /^<figure class="acp"/);
    assert.match(html, /<select name="preset" disabled>/);
    assert.equal((html.match(/<button [^>]*disabled>/g) || []).length, 14);
    assert.match(html, /Linux 6\.18: [A-Za-z]+\. The model gives the same\./);
    assert.equal((html.match(/<li class="acp-stage"/g) || []).length, 8);
    assert.doesNotMatch(html, /undefined|NaN|\u2014/);
  }
  assert.match(r.render({}), /data-preset="read"/);
  assert.match(r.render({ preset: "nope" }), /data-preset="read"/);
  for (const s of m.allSetups()) {
    const o = m.openat(s);
    assert.doesNotMatch(r.result(s, o) + r.stages(o), /undefined|NaN|\u2014/);
  }
});
