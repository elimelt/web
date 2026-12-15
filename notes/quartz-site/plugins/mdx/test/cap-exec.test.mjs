// Checks the execve capability model against Linux 6.18 itself:
// cap-exec.fixture.json is a copy of
// identity-and-capabilities-experiments/execve-matrix.json, 26 process states
// and target files run through launch.c, with the target's /proc/self/status
// (report.c) or execve's errno. Also checks the model against the
// capabilities(7) formulas, written out separately here, on random states
// where only those formulas apply.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/cap-exec/model.ts");
const r = await load("components/cap-exec/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./cap-exec.fixture.json", import.meta.url)));
const h = (s) => BigInt(`0x${s}`);
const FILES = {
  plain: {},
  suid_root: { suid: 0 },
  suid_nobody: { suid: 65534 },
  fcap_raw_ep: { fP: 0x2000n, fE: true },
  fcap_raw_p: { fP: 0x2000n },
  fcap_admin_i: { fI: 0x1000n },
  fcap_raw_ei: { fI: 0x2000n, fE: true },
  fcap_all_ep: { fP: (1n << 41n) - 1n, fE: true },
  fcap_suid_raw_ep: { suid: 0, fP: 0x2000n, fE: true },
};

const inputOf = (c) => ({
  before: { ruid: c.before.ruid, euid: c.before.euid, inh: h(c.before.inh), perm: h(c.before.perm), eff: h(c.before.eff), bset: h(c.before.bset), amb: h(c.before.amb), nnp: c.before.nnp, noroot: c.before.noroot },
  file: { suid: c.file.suid ?? null, fP: h(c.file.fP), fI: h(c.file.fI), fE: c.file.fE },
});

test("the model reproduces all 26 recorded execve cases: masks, uids and EPERM", () => {
  assert.equal(fixture.kernel, "Linux 6.18.44");
  assert.equal(fixture.cases.length, 26);
  let eperm = 0;
  for (const c of fixture.cases) {
    const { before, file } = inputOf(c);
    // The file sets in the JSON are the ones matrix.py put on each target.
    const f = FILES[c.file.name];
    assert.equal(file.fP, f.fP ?? 0n, c.name);
    assert.equal(file.fI, f.fI ?? 0n, c.name);
    assert.equal(file.suid, f.suid ?? null, c.name);
    const res = m.execve(before, file);
    if ("execve_errno" in c.after) {
      assert.equal(c.after.execve_errno, 1);
      assert.equal(res.error, "EPERM", c.name);
      assert.equal(res.after, null);
      eperm++;
      continue;
    }
    assert.equal(res.error, null, c.name);
    const a = res.after;
    assert.equal(a.inh, h(c.after.Inh), `${c.name} CapInh`);
    assert.equal(a.perm, h(c.after.Prm), `${c.name} CapPrm`);
    assert.equal(a.eff, h(c.after.Eff), `${c.name} CapEff`);
    assert.equal(a.bset, h(c.after.Bnd), `${c.name} CapBnd`);
    assert.equal(a.amb, h(c.after.Amb), `${c.name} CapAmb`);
    assert.equal(a.ruid, c.after.ruid, `${c.name} ruid`);
    assert.equal(a.euid, c.after.euid, `${c.name} euid`);
    assert.equal(a.suid, c.after.suid, `${c.name} suid`);
  }
  assert.equal(eperm, 2);
});

test("data.ts holds the same 26 cases as the fixture, in order", () => {
  assert.equal(m.CASES.length, fixture.cases.length);
  fixture.cases.forEach((c, i) => {
    const d = m.CASES[i];
    const { before, file } = inputOf(c);
    assert.equal(d.name, c.name);
    assert.equal(d.file, c.file.name);
    assert.ok(m.sameInput(d.before, d.fcaps, before, file), c.name);
    assert.ok(m.sameResult(m.execve(before, file), d.after), c.name);
    assert.equal(m.findCase(before, file).key, d.key);
  });
  assert.equal(new Set(m.CASES.map((c) => c.key)).size, 26);
});

test("the rule lines name what fired", () => {
  const text = (key) => {
    const c = m.CASES.find((x) => x.key === key);
    return m.execve(c.before, c.fcaps).rules.map((x) => x.text).join("\n");
  };
  assert.match(text("raw-ep-no-bset"), /execve fails with EPERM: CAP_NET_RAW is in fP but not in the bounding set/);
  assert.match(text("user-all-ep"), /execve fails with EPERM: CAP_SYS_RESOURCE is in fP but not in the bounding set/);
  assert.match(text("user-suid-root"), /root rule \(euid 0\): fP = fI = all/);
  assert.match(text("ambient-fcap"), /ambient cleared: file has capabilities/);
  assert.match(text("ambient-suid-root"), /ambient cleared: euid changed/);
  assert.match(text("raw-ep-nnp"), /no_new_privs: permitted limited to old permitted/);
  assert.match(text("suid-root-nnp"), /set-user-ID bit ignored: no_new_privs/);
  assert.match(text("root-noroot"), /root rule off: SECBIT_NOROOT/);
  assert.match(text("suid-root-raw-ep"), /root rule skipped/);
  assert.match(text("ambient-plain"), /ambient kept: CAP_NET_RAW/);
  for (const c of m.CASES) {
    for (const x of m.execve(c.before, c.fcaps).rules) assert.doesNotMatch(x.text, /\u2014|undefined/);
  }
});

// capabilities(7), for a non-root caller, no set-user-ID, no no_new_privs:
//   P'(ambient)     = (file is privileged) ? 0 : P(ambient)
//   P'(permitted)   = (P(inheritable) & F(inheritable)) | (F(permitted) & P(bounding)) | P'(ambient)
//   P'(effective)   = F(effective) ? P'(permitted) : P'(ambient)
//   P'(inheritable) = P(inheritable); P'(bounding) = P(bounding)
// and execve fails with EPERM if F(effective) and some F(permitted) bit is outside the new permitted set.
test("random non-root states follow the capabilities(7) formulas", () => {
  let seed = 12345;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed;
  };
  const caps = [1, 7, 12, 13, 21, 24, 30, 40];
  const mask = () => caps.reduce((acc, c) => (rnd() % 3 === 0 ? acc | (1n << BigInt(c)) : acc), 0n);
  let checked = 0, failed = 0;
  for (let i = 0; i < 4000; i++) {
    const perm = mask();
    const inh = mask();
    const before = { ruid: 1000, euid: 1000, inh, perm, eff: perm & mask(), bset: (1n << 41n) - 1n & ~mask(), amb: perm & inh & mask(), nnp: false, noroot: rnd() % 2 === 0 };
    const fE = rnd() % 2 === 0;
    const file = { suid: null, fP: rnd() % 3 ? mask() : 0n, fI: rnd() % 3 ? mask() : 0n, fE };
    const priv = file.fP !== 0n || file.fI !== 0n || fE;
    const amb = priv ? 0n : before.amb;
    const fromFile = (before.inh & file.fI) | (file.fP & before.bset);
    const perm2 = fromFile | amb;
    const res = m.execve(before, file);
    if (fE && file.fP & ~fromFile) {
      assert.equal(res.error, "EPERM");
      failed++;
      continue;
    }
    assert.equal(res.error, null);
    assert.equal(res.after.amb, amb);
    assert.equal(res.after.perm, perm2);
    assert.equal(res.after.eff, fE ? perm2 : amb);
    assert.equal(res.after.inh, before.inh);
    assert.equal(res.after.bset, before.bset);
    assert.equal(res.after.euid, 1000);
    checked++;
  }
  assert.ok(checked > 2000 && failed > 100);
});

test("root rules: SECBIT_NOROOT turns them off, and a real uid 0 alone does not set effective", () => {
  const full = m.MACHINE_BSET;
  const b = { ruid: 0, euid: 1000, inh: 0n, perm: full, eff: 0n, bset: full, amb: 0n, nnp: false, noroot: false };
  const f = { suid: null, fP: 0n, fI: 0n, fE: false };
  assert.equal(m.execve(b, f).after.perm, full);
  assert.equal(m.execve(b, f).after.eff, 0n);
  assert.equal(m.execve({ ...b, noroot: true }, f).after.perm, 0n);
  // Root's inheritable set joins the bounding set in the root rule.
  const out = m.execve({ ...b, euid: 0, bset: full & ~(1n << 21n), inh: 1n << 21n, perm: full }, f).after;
  assert.equal(out.perm, full);
});

test("editing keeps the invariants: effective and ambient within permitted, ambient within inheritable", () => {
  let s = { before: { ...m.CASES[0].before, perm: 0n, eff: 0n, inh: 0n, amb: 0n }, file: { ...m.CASES[0].fcaps } };
  s = m.setBits(s.before, s.file, "amb", 1n << 13n, true);
  assert.equal(s.before.perm & (1n << 13n), 1n << 13n);
  assert.equal(s.before.inh & (1n << 13n), 1n << 13n);
  assert.ok(m.valid(s.before));
  s = m.setBits(s.before, s.file, "eff", 1n << 7n, true);
  assert.ok(m.valid(s.before));
  s = m.setBits(s.before, s.file, "perm", (1n << 13n) | (1n << 7n), false);
  assert.equal(s.before.eff, 0n);
  assert.equal(s.before.amb, 0n);
  assert.ok(m.valid(s.before));
  s = m.setBits(s.before, s.file, "fP", m.OTHERS_MASK, true);
  assert.equal(s.file.fP, m.OTHERS_MASK);
  assert.equal(m.OTHERS.length + m.SHOWN.length, 41);
  for (const c of m.CASES) assert.ok(m.valid(c.before), c.key);
});

test("render: markup for every recorded case, controls disabled, recorded match shown", () => {
  for (const c of m.CASES) {
    const html = r.render({ preset: c.key });
    assert.match(html, /^<figure class="cpx"/);
    assert.match(html, /<select name="preset" disabled>/);
    // 8 cells x 7 editable rows, plus fE, plus 2+2+3+2 uid and flag buttons
    assert.equal((html.match(/<button [^>]*disabled>/g) || []).length, 7 * 7 + 1 + 9);
    assert.match(html, /Linux 6\.18 recorded the same result\./);
    assert.doesNotMatch(html, /undefined|NaN|\u2014/);
    if ("errno" in c.after) assert.match(html, /execve fails: EPERM/);
  }
  assert.match(r.render({}), /data-preset="user-suid-root"/);
  assert.match(r.render({ preset: 1 }), /data-preset="root-plain"/);
  // A state that was not recorded says so.
  const s = r.initialState("user-plain");
  s.before.euid = 0;
  assert.match(r.match(s, m.execve(s.before, s.file)).text, /^Not one of the 26 recorded cases/);
  assert.equal(r.hex16(0x1fffeffffffn), "000001fffeffffff");
});
