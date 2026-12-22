// Checks the JIT explorer's data and register map. The register assignment in
// model.ts is the one in arch/x86/net/bpf_jit_comp.c; the tests check it
// against the kernel's actual output: for every register move, immediate add
// and 64-bit load among the three programs, the JIT emitted the x86
// instruction the map predicts. Also checks that the data covers every BPF
// instruction once and every byte of JIT output.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const exp = path.join(here, "../../../../content/systems/operating-systems/ebpf/isa-and-jit-experiments");
const model = await load("components/jit-explorer/model.ts");
const view = await load("components/jit-explorer/render.ts");
const { PROGRAMS } = await load("components/jit-explorer/data.ts");

test("the figure's data is build_jit_data.py's output", () => {
  assert.deepEqual(PROGRAMS, JSON.parse(readFileSync(path.join(exp, "jit-explorer.json"), "utf8")));
});

test("every BPF instruction appears once and the x86 code is contiguous", () => {
  for (const p of PROGRAMS) {
    const idx = p.groups.flatMap((g) => g.bpf.map(([i]) => i));
    assert.deepEqual(idx, [...Array(p.n_bpf).keys()], p.name);
    const x86 = p.groups.flatMap((g) => g.x86);
    assert.equal(x86.length, p.n_x86);
    let off = 0;
    for (const [o, bytes] of x86) {
      assert.equal(o, off, `${p.name} at ${o}`);
      off += model.byteLen(bytes);
    }
    assert.equal(off, p.jited_bytes, p.name);
  }
});

test("the register map predicts the JIT's moves, adds and loads", () => {
  const X = model.X86_OF;
  const w32 = { rax: "eax", rdi: "edi", rsi: "esi", rdx: "edx", rcx: "ecx", r8: "r8d", rbx: "ebx", r13: "r13d", r14: "r14d", r15: "r15d" };
  let checked = 0;
  for (const p of PROGRAMS) for (const g of p.groups) {
    const asm = g.x86.map((x) => x[2]);
    for (const [, t] of g.bpf) {
      let m;
      if ((m = t.match(/^\(bf\) (r\d+) = (r\d+)$/))) {
        assert.ok(asm.includes(`mov ${X[m[1]]},${X[m[2]]}`), `${p.name}: ${t} in ${asm}`);
        checked++;
      } else if ((m = t.match(/^\(07\) (r\d+) \+= (-?\d+)$/))) {
        const n = Number(m[2]);
        const imm = n < 0 ? `0x${(2n ** 64n + BigInt(n)).toString(16)}` : `0x${n.toString(16)}`;
        assert.ok(asm.includes(`add ${X[m[1]]},${imm}`), `${p.name}: ${t} in ${asm}`);
        checked++;
      } else if ((m = t.match(/^\(79\) (r\d+) = \*\(u64 \*\)\((r\d+) \+(\d+)\)$/))) {
        assert.ok(asm.includes(`mov ${X[m[1]]},QWORD PTR [${X[m[2]]}+0x${Number(m[3]).toString(16)}]`), `${p.name}: ${t} in ${asm}`);
        checked++;
      } else if ((m = t.match(/^\(b7\) (r\d+) = (\d+)$/))) {
        const n = Number(m[2]);
        // r = 0 becomes xor of the 32-bit register with itself; other immediates a 32-bit mov
        const want = n === 0 ? `xor ${w32[X[m[1]]]},${w32[X[m[1]]]}` : `mov ${w32[X[m[1]]]},0x${n.toString(16)}`;
        assert.ok(asm.includes(want), `${p.name}: ${t} in ${asm}`);
        checked++;
      }
    }
  }
  assert.ok(checked >= 20, `checked ${checked}`);
});

test("tokens mark registers of every width", () => {
  const regs = (ts) => ts.filter((t) => t.reg).map((t) => t.reg);
  assert.deepEqual(regs(model.x86Tokens("mov DWORD PTR [rbp-0x4],edi")), ["r10", "r1"]);
  assert.deepEqual(regs(model.x86Tokens("mov r8d,DWORD PTR [rsi+0x0]")), ["r5", "r2"]);
  assert.deepEqual(regs(model.x86Tokens("lock add QWORD PTR [rax+0x0],rdi")), ["r0", "r1"]);
  assert.deepEqual(regs(model.bpfTokens("(bf) r2 = r10")), ["r2", "r10"]);
  assert.deepEqual(model.x86Tokens("jae 0x47").map((t) => t.text).join(""), "jae 0x47");
});

test("the prologue is the patchable nops and the frame setup", () => {
  for (const p of PROGRAMS) {
    const first = p.groups[0].x86.map((x) => x[2]);
    assert.match(first[0], /^nop/);
    assert.match(first[1], /^nop/);
    assert.equal(first[2], "push rbp");
    assert.equal(first[3], "mov rbp,rsp");
    const last = p.groups.at(-1).x86.map((x) => x[2]);
    assert.deepEqual(last.slice(-2), ["leave", "ret"]);
  }
});

test("the register map counts each register's uses, and r6 to r9 are unused", () => {
  for (let program = 0; program < PROGRAMS.length; program++) {
    const uses = view.usesOf(program);
    // independent count: every rN in the bpftool text, N from 0 to 10, not part of a longer word
    const text = PROGRAMS[program].groups.flatMap((g) => g.bpf.map(([, t]) => t)).join("\n");
    for (const r of model.BPF_REGS) assert.equal(uses[r], (text.match(new RegExp(`(?<![\\w])${r}(?![\\w])`, "g")) ?? []).length, `${program} ${r}`);
    // the note: none of the three programs uses the callee-saved r6 to r9, so no push in the prologue
    for (const r of ["r6", "r7", "r8", "r9"]) assert.equal(uses[r], 0);
    const pushes = PROGRAMS[program].groups.flatMap((g) => g.x86).filter((x) => /^push /.test(x[2]));
    assert.deepEqual(pushes.map((x) => x[2]), ["push rbp"]);
  }
});

test("render produces disabled controls and no stray text", () => {
  const html = view.render({});
  // three program buttons and one key per BPF register, all disabled until the script runs
  assert.equal((html.match(/<button[^>]* disabled>/g) ?? []).length, PROGRAMS.length + 11);
  assert.equal((html.match(/class="jex-key/g) ?? []).length, 11);
  assert.match(html, /data-reg="r1" aria-pressed="true"/);
  for (const r of model.BPF_REGS) assert.match(html, new RegExp(`<span class="jex-kb">${r}</span><span class="jex-kx">${model.X86_OF[r]}</span>`));
  assert.doesNotMatch(html, /—|NaN|undefined/);
  for (let program = 0; program < PROGRAMS.length; program++) for (const reg of [null, ...model.BPF_REGS]) {
    assert.doesNotMatch(view.tableHtml({ program, reg }) + view.summaryHtml({ program, reg }) + view.mapHtml({ program, reg }), /NaN|undefined/);
  }
});
