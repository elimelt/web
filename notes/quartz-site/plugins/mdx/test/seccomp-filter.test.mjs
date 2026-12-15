// Checks the seccomp filter figure against independent references:
//  - seccomp-filter.fixture.json, written by seccomp-filter.gen.py with the
//    experiment's own Python interpreter (cbpf.py): action and instruction
//    count for every x86_64 syscall number 0..469 under both programs, plus
//    argument, x32 and i386 cases;
//  - docker-default.json, the profile the programs were compiled from, read
//    here with the same selection rules gen_profile.py applied;
//  - results.jsonl, the cost sweep, for the medians in data.ts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/seccomp-filter/model.ts");
const r = await load("components/seccomp-filter/render.ts");
const d = await load("components/seccomp-filter/data.ts");
const fx = JSON.parse(readFileSync(new URL("./seccomp-filter.fixture.json", import.meta.url), "utf8"));
const EXP = new URL("../../../../content/systems/security/seccomp-experiments/", import.meta.url);
const zeros = [0n, 0n, 0n, 0n, 0n, 0n];
const X86_64 = m.AUDIT_ARCH_X86_64;

test("the programs in data.ts are the exported .bpf files", () => {
  for (const [layout, file, n] of [["linear", "docker-opt1.bpf", 331], ["tree", "docker-opt2.bpf", 409]]) {
    const bytes = readFileSync(new URL(file, EXP));
    assert.deepEqual(m.program(layout), m.decode(new Uint8Array(bytes)));
    assert.equal(m.program(layout).length, n);
  }
});

test("action and instruction count equal cbpf.py for every syscall number and both layouts", () => {
  assert.equal(fx.nr_syscalls, m.NR_SYSCALLS);
  for (const layout of m.LAYOUTS) {
    const p = m.program(layout);
    fx.runs[layout].forEach(([ret, n], nr) => {
      const got = m.run(p, { nr, arch: X86_64, args: zeros });
      assert.equal(got.ret, ret, `${layout} nr ${nr}`);
      assert.equal(got.pcs.length, n, `${layout} nr ${nr} count`);
      assert.equal(got.pcs[0], 0);
      assert.equal(p[got.pcs[got.pcs.length - 1]].code & 7, 6, "ends at a RET");
    });
    for (const [nr, arch, a0, ret, n] of fx.cases[layout]) {
      const got = m.run(p, { nr, arch, args: [BigInt(a0), 0n, 0n, 0n, 0n, 0n] });
      assert.equal(got.ret, ret, `${layout} nr ${nr} arch ${arch} arg ${a0}`);
      assert.equal(got.pcs.length, n, `${layout} nr ${nr} arch ${arch} arg ${a0} count`);
    }
  }
});

// The profile's rules for amd64 with Docker's default capabilities, as gen_profile.py selects them.
const profile = JSON.parse(readFileSync(new URL("docker-default.json", EXP), "utf8"));
const DEFAULT_CAPS = new Set(["CAP_CHOWN", "CAP_DAC_OVERRIDE", "CAP_FSETID", "CAP_FOWNER", "CAP_MKNOD", "CAP_NET_RAW", "CAP_SETGID", "CAP_SETUID", "CAP_SETFCAP", "CAP_SETPCAP", "CAP_NET_BIND_SERVICE", "CAP_SYS_CHROOT", "CAP_KILL", "CAP_AUDIT_WRITE"]);
const rules = new Map();
for (const s of profile.syscalls) {
  const inc = s.includes ?? {}, exc = s.excludes ?? {};
  if (inc.arches && !inc.arches.includes("amd64")) continue;
  if (exc.arches && exc.arches.includes("amd64")) continue;
  if (inc.caps && !inc.caps.every((c) => DEFAULT_CAPS.has(c))) continue;
  if (exc.caps && exc.caps.some((c) => DEFAULT_CAPS.has(c))) continue;
  for (const name of s.names) {
    if (!(name in fx.names)) continue; // not an x86_64 syscall
    const list = rules.get(name) ?? [];
    list.push({ allow: s.action === "SCMP_ACT_ALLOW", args: (s.args ?? []).length, errno: s.errnoRet ?? 1 });
    rules.set(name, list);
  }
}
const plainAllow = new Set([...rules].filter(([, l]) => l.every((x) => x.allow && x.args === 0)).map(([n]) => fx.names[n]));

test("the profile's unconditional rules are ALLOW and syscalls outside it are ERRNO(EPERM)", () => {
  assert.equal(plainAllow.size, 298);
  const inProfile = new Set([...rules.keys()].map((n) => fx.names[n]));
  for (const layout of m.LAYOUTS) {
    const p = m.program(layout);
    for (let nr = 0; nr < m.NR_SYSCALLS; nr++) {
      const got = m.run(p, { nr, arch: X86_64, args: zeros }).ret;
      if (plainAllow.has(nr)) assert.equal(got, m.RET.ALLOW, `${layout} ${m.syscallName(nr)}`);
      if (!inProfile.has(nr)) assert.equal(got, 0x00050001, `${layout} nr ${nr} ${m.syscallName(nr)}`);
    }
    // clone3 has its own rule: ERRNO(ENOSYS), so that glibc falls back to clone.
    assert.equal(m.actionName(m.run(p, { nr: fx.names.clone3, arch: X86_64, args: zeros }).ret), "ERRNO(ENOSYS)");
  }
});

test("the action cache holds exactly the ALLOW rules without argument conditions", () => {
  for (const layout of m.LAYOUTS) {
    const p = m.program(layout);
    const pure = [];
    for (let nr = 0; nr < m.NR_SYSCALLS; nr++) if (m.constAllow(p, nr, X86_64, false).allow) pure.push(nr);
    assert.deepEqual(pure, [...plainAllow].sort((a, b) => a - b), layout);
    // Linux 6.18 adds uretprobe (335) and uprobe (336) on the native arch.
    assert.deepEqual(m.cacheable(p, X86_64), [...pure, 335, 336].sort((a, b) => a - b));
    assert.deepEqual(m.cacheable(p, m.AUDIT_ARCH_I386), []);
    // The argument rules are not cacheable because the path loads args[0].
    for (const name of ["personality", "clone", "socket"]) {
      const c = m.constAllow(p, fx.names[name], X86_64);
      assert.equal(c.reason, "load");
      assert.ok([16, 20].includes(p[c.pc].k), "a word of args[0]");
    }
  }
});

test("the cache's emulation agrees with the interpreter whatever the arguments", () => {
  let seed = 12345;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) >>> 0;
    return BigInt(seed) << 32n | BigInt((seed * 2654435761) >>> 0);
  };
  for (const layout of m.LAYOUTS) {
    const p = m.program(layout);
    for (let nr = 0; nr < m.NR_SYSCALLS; nr++) {
      const c = m.constAllow(p, nr, X86_64, false);
      const args = [rnd(), rnd(), rnd(), rnd(), rnd(), rnd()];
      const got = m.run(p, { nr, arch: X86_64, ip: rnd(), args });
      if (c.reason === "ret") {
        assert.equal(got.ret, c.ret, `${layout} nr ${nr}`);
        assert.equal(got.pcs[got.pcs.length - 1], c.pc);
        assert.ok(got.loads.every((k) => k < 8));
      } else assert.ok(got.loads.some((k) => k >= 16), `${layout} nr ${nr} loads an argument`);
    }
  }
});

test("the measured medians in data.ts equal results.jsonl", () => {
  const runs = new Map();
  for (const line of readFileSync(new URL("results.jsonl", EXP), "utf8").trim().split("\n")) {
    const o = JSON.parse(line);
    const k = `${o.mode}/${o.param}`;
    runs.set(k, [...(runs.get(k) ?? []), o.ns_per_call]);
  }
  const med = (k) => {
    const v = [...runs.get(k)].sort((a, b) => a - b);
    assert.equal(v.length, 5, k);
    return v[2];
  };
  assert.equal(d.MEASURED.getpidNone, med("none/0"));
  assert.equal(d.MEASURED.personalityNone, med("none_arg/0"));
  assert.equal(d.MEASURED.getpid.linear, med("docker/1"));
  assert.equal(d.MEASURED.getpid.tree, med("docker/2"));
  assert.equal(d.MEASURED.personality.linear, med("docker_arg/1"));
  assert.equal(d.MEASURED.personality.tree, med("docker_arg/2"));
  assert.equal(Math.round(d.MEASURED.getpid.linear * 10) / 10, 108.6);
  assert.equal(Math.round(d.MEASURED.personality.linear * 10) / 10, 168.1);
  assert.equal(Math.round(d.MEASURED.personality.tree * 10) / 10, 106.8);
  assert.equal(Math.round(d.MEASURED.getpidNone * 10) / 10, 94.4);
});

test("disassembly, names and argument parsing", () => {
  assert.equal(m.syscallName(39), "getpid");
  assert.equal(m.syscallName(335), "uretprobe");
  assert.equal(m.syscallName(469), "file_setattr");
  assert.equal(m.syscallName(400), "");
  assert.equal(m.parseArg("0xffffffff"), 0xffffffffn);
  assert.equal(m.parseArg("17"), 17n);
  assert.equal(m.parseArg("-1"), null);
  assert.equal(m.parseArg("0x1" + "0".repeat(16)), null);
  const p = m.program("linear");
  assert.equal(m.disasm(p[0], 0), "A = arch");
  assert.equal(m.disasm(p[5], 5), "return KILL_THREAD");
  assert.match(m.disasm(p[6], 6, "nr"), /^if A == 0 \(read\) goto \d+ else 7$/);
  assert.equal(m.actionName(0x00050001), "ERRNO(EPERM)");
});

const PRESETS = [
  {},
  { layout: "tree" },
  { syscall: "personality", arg: "0xffffffff", layout: "tree" },
  { syscall: "personality", arg: "0x40000" },
  { syscall: "clone", arg: "0x10000011" },
  { syscall: 335 },
  { syscall: "400" },
  { syscall: "getpid", arch: "i386" },
  ...r.COMMON.map((c) => ({ syscall: c.name })),
];

test("render produces the whole figure for every preset", () => {
  for (const props of PRESETS) {
    const html = r.render(props);
    assert.match(html, /^<figure class="scf"/);
    for (const part of ["verdict", "strip", "trace", "overview", "measured", "argrow", "argchips", "maphead", "argname"]) assert.ok(html.includes(`data-part="${part}"`), part);
    assert.ok(html.includes('name="nr"') && html.includes('name="arg"') && html.includes('name="sysname"'));
    // Every control is disabled until the script runs.
    for (const tag of html.match(/<(button|input)\b[^>]*>/g)) assert.match(tag, / disabled/, tag);
    assert.ok(!html.includes(String.fromCharCode(0x2014)), "no em dash");
    assert.equal((html.match(/data-nr="/g) ?? []).length, m.NR_SYSCALLS);
  }
  const perso = r.render({ syscall: "personality", arg: "0xffffffff", layout: "tree" });
  assert.match(perso, /<b>ALLOW<\/b>/);
  assert.match(perso, /executes 18 of 409 instructions/);
  assert.match(perso, /miss\. The path loads args\[0\] \(high\) at pc \d+/);
  assert.ok(!/data-part="argrow" hidden/.test(perso));
  const getpid = r.render({});
  assert.match(getpid, /would execute 45 of 331 instructions and return ALLOW/);
  assert.match(getpid, /Action cache: hit/);
  assert.match(getpid, /298 of 470 x86_64 syscall numbers are cached/);
  assert.match(getpid, /data-part="argrow" hidden/);
  assert.match(getpid, /more comparisons, all false/);
  assert.match(r.render({ syscall: "personality", arg: "0x40000" }), /<b>ERRNO\(EPERM\)<\/b>/);
  assert.match(r.render({ syscall: "clone", arg: "0x10000011" }), /<b>ERRNO\(EPERM\)<\/b>/);
  assert.match(r.render({ syscall: 335 }), /never filters uretprobe and uprobe/);
  assert.match(r.render({ arch: "i386" }), /<b>KILL_THREAD<\/b>/);
});
