// Checks the trap-frame figure against an independent Python reference
// (content/.../2-the-kernel-abstraction-experiments/ref_frames.py), which
// parsed struct pt_regs and MSR_SYSCALL_MASK from the Linux v6.18 source and
// summarized the recorded registers and timing runs; and against the raw
// recording (trapframe.json) itself.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/trap-frame/model.ts");
const d = await load("components/trap-frame/data.ts");
const r = await load("components/trap-frame/render.ts");
const fx = JSON.parse(readFileSync(new URL("./trap-frame.fixture.json", import.meta.url)));
const rec = JSON.parse(
  readFileSync(
    new URL(
      "../../../../content/systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction-experiments/trapframe.json",
      import.meta.url,
    ),
  ),
);
const h = (s) => parseInt(s, 16);

test("pt_regs layout and push order match the v6.18 header", () => {
  assert.deepEqual([...m.PT_REGS_FIELDS], fx.pt_regs_fields);
  assert.deepEqual(m.pushOrder(), fx.push_order);
  assert.equal(m.PT_REGS_BYTES, fx.pt_regs_bytes);
});

test("SYSCALL masks RFLAGS with the kernel's MSR_SYSCALL_MASK", () => {
  assert.equal(m.hex(m.syscallMask()), fx.fmask);
  assert.equal(m.hex(m.maskFlags(h(rec.syscall.entry_stop.eflags))), fx.kernel_entry_rflags);
  assert.equal(m.ifSet(m.maskFlags(0x246)), false);
});

test("SYSRET checks agree with the reference on the recorded exit frame", () => {
  const e = rec.syscall.exit_stop;
  const got = m.sysretChecks({ ip: h(e.rip), cx: h(e.rcx), r11: h(e.r11), flags: h(e.eflags), cs: h(e.cs), ss: h(e.ss) });
  assert.deepEqual(got.map((c) => c.ok), Object.values(fx.sysret));
  // A flag image with RF set (as after a fault) fails the last check.
  const rf = m.sysretChecks({ ip: 1, cx: 1, r11: 0x10246, flags: 0x10246, cs: 0x33, ss: 0x2b });
  assert.equal(rf.at(-1).ok, false);
});

test("page-fault error code and RF bit decode as the reference does", () => {
  const uc = rec.fault.ucontext;
  assert.deepEqual(m.pfErrorBits(h(uc.err)), fx.fault_error_bits);
  assert.equal(m.rfSet(h(uc.eflags)), fx.fault_rf_set);
  assert.ok(fx.fault_cr2_is_page && fx.fault_rip_is_store);
});

test("data.ts is the recording", () => {
  const s = d.RECORD.syscall;
  assert.equal(s.afterSyscall, rec.syscall.after_syscall_label);
  assert.deepEqual({ ...s.entry }, rec.syscall.entry_stop);
  assert.deepEqual({ ...s.exit }, rec.syscall.exit_stop);
  assert.deepEqual(
    { ...s.userAfter },
    { rax: rec.syscall.user_after.rax, rcx: rec.syscall.user_after.rcx, r11: rec.syscall.user_after.r11, rflagsBefore: rec.syscall.user_after.rflags_before },
  );
  const f = d.RECORD.fault;
  assert.deepEqual({ ...f.ucontext }, rec.fault.ucontext);
  assert.equal(f.page, rec.fault.page);
  assert.equal(f.faultInsn, rec.fault.fault_insn_label);
  assert.equal(f.rspBefore, rec.fault.rsp_before);
  assert.equal(f.ucontextAddr, rec.fault.ucontext_addr);
  assert.equal(f.byteAfterRetry, rec.fault.byte_after_retry);
  for (const [k, v] of Object.entries(d.COST)) {
    for (const stat of ["median", "min", "max"]) assert.ok(Math.abs(v[stat] - fx.cost[k][stat]) < 1e-3, `${k} ${stat}`);
  }
});

test("system call steps: the frame ptrace saw, then the return value", () => {
  const st = m.steps("syscall");
  assert.equal(st[0].mode, "user");
  assert.equal(st.at(-1).mode, "user");
  assert.ok(st.slice(1, -1).every((s) => s.mode === "kernel"));
  const frameAt = (i) => Object.fromEntries(st[i].regions[0].slots.map((s) => [s.key, s.value]));
  assert.ok(Object.values(frameAt(0)).every((v) => v === null));
  const e = rec.syscall.entry_stop;
  const f4 = frameAt(4);
  assert.equal(f4.ip, e.rip);
  assert.equal(f4.cx, e.rcx);
  assert.equal(f4.r11, e.r11);
  assert.equal(f4.flags, e.eflags);
  assert.equal(f4.sp, e.rsp);
  assert.equal(f4.cs, e.cs);
  assert.equal(f4.ss, e.ss);
  assert.equal(f4.orig_ax, String(e.orig_rax));
  assert.equal(f4.ax, "−38");
  assert.equal(frameAt(5).ax, String(rec.syscall.exit_stop.rax));
  // Slots are listed in push order (pt_regs grouped, highest address first).
  const order = st[4].regions[0].slots.flatMap((s) => s.label.replace("r12–r15", "r12, r13, r14, r15").split(", "));
  assert.deepEqual(order.map((x) => (x === "flags" ? "flags" : x)), fx.push_order);
  assert.ok(st[6].text.includes("SYSRET"));
  assert.ok(Object.values(frameAt(7)).every((v) => v === null));
});

test("page-fault steps: hardware frame, signal frame, restored frame", () => {
  const st = m.steps("fault");
  const uc = rec.fault.ucontext;
  const slots = (i, r) => Object.fromEntries(st[i].regions[r].slots.map((s) => [s.key, s]));
  const hw = slots(2, 0);
  for (const k of ["ss", "sp", "flags", "cs", "ip", "orig_ax"]) assert.equal(hw[k].who, "cpu", k);
  assert.equal(hw.flags.value, uc.eflags);
  assert.equal(hw.ip.value, uc.rip);
  assert.equal(hw.orig_ax.value, uc.err);
  assert.equal(slots(3, 0).gprs.who, "entry");
  const sig = slots(5, 1);
  assert.equal(sig.uc_trapno.value, String(uc.trapno));
  assert.equal(sig.uc_cr2.value, uc.cr2);
  assert.ok(st[5].text.includes(fx.signal_frame_bytes.toLocaleString("en-US")));
  assert.equal(slots(7, 0).ip.value, uc.rip);
  assert.ok(st[7].text.includes("IRET"));
  assert.equal(st.at(-1).mode, "user");
});

test("render: step 0, controls disabled, texts fit the reserved height", () => {
  for (const key of m.PRESET_KEYS) {
    const html = r.render({ preset: key });
    assert.match(html, /Step 0 of /);
    assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "every button starts disabled");
    for (const s of m.steps(key)) {
      assert.ok(s.text.length <= 300, `${key}: ${s.text.length} chars`);
      assert.ok(!s.text.includes("NaN") && !s.text.includes("undefined"));
    }
  }
  assert.equal(m.presetKey("nope"), "syscall");
});

test("registers a step writes are marked, and each one changes", () => {
  for (const key of m.PRESET_KEYS) {
    const st = m.steps(key);
    assert.ok(st[0].cpu.every((g) => g.who === null), `${key}: nothing is written before the entry`);
    for (let i = 1; i < st.length; i++) {
      const prev = Object.fromEntries(st[i - 1].cpu.map((g) => [g.name, g.value]));
      for (const g of st[i].cpu.filter((g) => g.who)) assert.notEqual(g.value, prev[g.name], `${key} step ${i} ${g.name}`);
      assert.ok(st[i].cpu.some((g) => g.who) || i === st.length - 1, `${key} step ${i} writes some register`);
    }
  }
  const sc = m.steps("syscall");
  const reg = (st, i, n) => st[i].cpu.find((g) => g.name === n);
  // SYSCALL: the processor writes RCX (next RIP) and R11 (old RFLAGS) and masks RFLAGS.
  assert.deepEqual(reg(sc, 1, "RCX"), { name: "RCX", value: rec.syscall.after_syscall_label, who: "cpu" });
  assert.equal(reg(sc, 1, "R11").value, rec.syscall.entry_stop.eflags);
  assert.ok(reg(sc, 1, "RFLAGS").value.startsWith(fx.kernel_entry_rflags));
  // The #PF: the processor writes the faulting address to CR2.
  const pf = m.steps("fault");
  assert.deepEqual(reg(pf, 1, "CR2"), { name: "CR2", value: rec.fault.ucontext.cr2, who: "cpu" });
  // Rendered rows carry the writer's class only when written.
  const html = r.cpu(sc[1]);
  assert.equal((html.match(/tf-fresh/g) ?? []).length, 5);
  assert.match(html, /class="tf-reg tf-by-cpu tf-fresh"[^>]*><dt>RCX<\/dt>/);
});

test("each instance has its own caption and an explanation box sized by every step", () => {
  const sc = r.render({ preset: "syscall" });
  const pf = r.render({ preset: "fault" });
  const cap = (html) => html.match(/<figcaption>(.*)<\/figcaption>/s)[1];
  assert.match(cap(sc), /ptrace/);
  assert.doesNotMatch(cap(sc), /ucontext|page fault/i);
  assert.match(cap(pf), /ucontext/);
  assert.doesNotMatch(cap(pf), /ptrace|getpid/);
  for (const [key, html] of [["syscall", sc], ["fault", pf]]) {
    assert.equal((html.match(/class="tf-sizer"/g) ?? []).length, m.steps(key).length);
    assert.doesNotMatch(html, /tf-sw-fresh/);
  }
});
