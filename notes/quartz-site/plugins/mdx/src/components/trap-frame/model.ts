// The trap-frame figure's model: two recorded entries into the Linux 6.18
// kernel on x86-64 (a getpid system call and a page fault that becomes a
// SIGSEGV upcall), as a list of steps. Each step names where the CPU is, the
// registers that matter, and the saved frame, built by applying the writes
// the processor and the kernel make, in the order the v6.18 source makes
// them. Register values come from data.ts (recorded on a real guest); the
// kernel is not run here, so kernel addresses appear as symbol names.

import { COST, RECORD } from "./data";

export type PresetKey = "syscall" | "fault";
export const PRESET_KEYS: PresetKey[] = ["syscall", "fault"];
export const PRESETS: Record<PresetKey, { label: string; caption: string }> = {
  syscall: {
    label: "System call (getpid)",
    caption:
      "A replay of one getpid system call on x86-64 Linux 6.18, from user mode into the kernel and back. Register values were recorded with ptrace at the syscall-entry and -exit stops on a KVM guest. The kernel-side steps follow the v6.18 source; kernel addresses, which user space cannot see, appear as symbol names.",
  },
  fault: {
    label: "Page fault (store to a read-only page)",
    caption:
      "A replay of a store to a read-only page on x86-64 Linux 6.18: the page fault becomes a SIGSEGV upcall whose handler makes the page writable, and the store runs again. Register values were copied from the handler's ucontext on a KVM guest. The kernel-side steps follow the v6.18 source; kernel addresses appear as symbol names.",
  },
};

export function presetKey(v: unknown): PresetKey {
  return v === "fault" ? "fault" : "syscall";
}

/** x86-64 struct pt_regs (arch/x86/include/asm/ptrace.h), lowest address first. */
export const PT_REGS_FIELDS = [
  "r15", "r14", "r13", "r12", "bp", "bx", "r11", "r10", "r9", "r8",
  "ax", "cx", "dx", "si", "di", "orig_ax", "ip", "cs", "flags", "sp", "ss",
] as const;
export const PT_REGS_BYTES = 8 * PT_REGS_FIELDS.length;

/** The order the entry code pushes them: the reverse, highest address first. */
export const pushOrder = (): string[] => [...PT_REGS_FIELDS].reverse();

// RFLAGS bits.
const BIT: Record<string, number> = {
  CF: 0, PF: 2, AF: 4, ZF: 6, SF: 7, TF: 8, IF: 9, DF: 10, OF: 11, NT: 14, RF: 16, AC: 18, ID: 21,
};
/** The flags idt_syscall_init() writes to MSR_SYSCALL_MASK (arch/x86/kernel/cpu/common.c). */
export const SYSCALL_MASK_FLAGS = ["CF", "PF", "AF", "ZF", "SF", "TF", "IF", "DF", "OF", "IOPL", "NT", "RF", "AC", "ID"];

export function syscallMask(): number {
  let m = 0;
  for (const f of SYSCALL_MASK_FLAGS) m |= f === "IOPL" ? 3 << 12 : 1 << BIT[f];
  return m;
}

/** RFLAGS after SYSCALL: the processor clears every bit set in the mask. */
export const maskFlags = (flags: number): number => flags & ~syscallMask();

export const ifSet = (flags: number): boolean => ((flags >> BIT.IF) & 1) === 1;
export const rfSet = (flags: number): boolean => ((flags >> BIT.RF) & 1) === 1;

export const USER_CS = 0x33;
export const USER_DS = 0x2b;
export const KERNEL_CS = 0x10;
/** TASK_SIZE_MAX with 4-level paging: the top of the user half, less one guard page. */
export const TASK_SIZE_MAX = 2 ** 47 - 4096;

export interface Regs {
  ip: number;
  cx: number;
  r11: number;
  flags: number;
  cs: number;
  ss: number;
}

/** The tests do_syscall_64() applies before it returns with SYSRET instead of IRET. */
export function sysretChecks(r: Regs): { name: string; ok: boolean }[] {
  return [
    { name: "RCX = RIP", ok: r.cx === r.ip },
    { name: "R11 = RFLAGS", ok: r.r11 === r.flags },
    { name: "user CS and SS", ok: r.cs === USER_CS && r.ss === USER_DS },
    { name: "RIP below TASK_SIZE_MAX", ok: r.ip < TASK_SIZE_MAX },
    { name: "RF and TF clear", ok: (r.flags & ((1 << BIT.RF) | (1 << BIT.TF))) === 0 },
  ];
}

/** Names of the bits set in a #PF error code (Intel SDM Vol. 3A, 4.7). */
export function pfErrorBits(err: number): string[] {
  const names: [number, string][] = [[0, "P"], [1, "W"], [2, "U"], [3, "RSVD"], [4, "I/D"], [5, "PK"]];
  return names.filter(([b]) => (err >> b) & 1).map(([, n]) => n);
}

export const hex = (v: number): string => "0x" + v.toString(16);
const h = (s: string): number => parseInt(s, 16);
const dec = (v: number): string => (v < 0 ? "−" + -v : String(v));

/** ns to a short string: "61 ns", "2.95 µs". */
export function ns(v: number): string {
  return v >= 1000 ? `${(v / 1000).toFixed(2)} µs` : v >= 10 ? `${Math.round(v)} ns` : `${v.toFixed(1)} ns`;
}

// ---- Steps ----------------------------------------------------------------

export type Who = "cpu" | "entry" | "kernel";
export const WHO_LABEL: Record<Who, string> = { cpu: "processor", entry: "entry code", kernel: "kernel C code" };

export interface Slot {
  key: string;
  label: string;
  value: string | null;
  who: Who | null;
  fresh: boolean;
}
export interface Region {
  title: string;
  slots: Slot[];
}
/** A register shown beside the frame; who is set when this step writes it. */
export interface Reg {
  name: string;
  value: string;
  who: Who | null;
}
export interface Step {
  mode: "user" | "kernel";
  where: string;
  file: string;
  cpu: Reg[];
  regions: Region[];
  text: string;
}

type Write = [key: string, value: string, who: Who];
interface Op {
  mode: "user" | "kernel";
  where: string;
  file: string;
  cpu: [string, string][];
  set?: Record<string, Who>; // registers this step writes, and who writes them
  writes?: Write[];
  clear?: string[]; // slot keys popped or freed
  text: string;
}

const REGION_SLOTS: Record<PresetKey, { title: string; slots: [string, string][] }[]> = {
  syscall: [
    {
      title: "Kernel stack: struct pt_regs",
      slots: [
        ["ss", "ss"], ["sp", "sp"], ["flags", "flags"], ["cs", "cs"], ["ip", "ip"], ["orig_ax", "orig_ax"],
        ["dsd", "di, si, dx"], ["cx", "cx"], ["ax", "ax"], ["r8_10", "r8, r9, r10"], ["r11", "r11"],
        ["callee", "bx, bp, r12–r15"],
      ],
    },
  ],
  fault: [
    {
      title: "Kernel stack: struct pt_regs",
      slots: [
        ["ss", "ss"], ["sp", "sp"], ["flags", "flags"], ["cs", "cs"], ["ip", "ip"],
        ["orig_ax", "error code"], ["gprs", "15 registers"],
      ],
    },
    {
      title: "User stack: signal frame (ucontext)",
      slots: [
        ["uc_rip", "rip"], ["uc_rsp", "rsp"], ["uc_eflags", "eflags"],
        ["uc_trapno", "trapno"], ["uc_err", "err"], ["uc_cr2", "cr2"],
      ],
    },
  ],
};

function syscallOps(): Op[] {
  const s = RECORD.syscall;
  const user = { rsp: s.entry.rsp, flags: h(s.entry.eflags) };
  const after = s.afterSyscall;
  const insn = hex(h(after) - 2); // SYSCALL is 2 bytes (0f 05)
  const kflags = maskFlags(user.flags);
  const exit = s.exit;
  const checks = sysretChecks({
    ip: h(exit.rip), cx: h(exit.rcx), r11: h(exit.r11), flags: h(exit.eflags), cs: h(exit.cs), ss: h(exit.ss),
  });
  const failed = checks.filter((c) => !c.ok).map((c) => c.name);
  const verdict = failed.length === 0 ? "All five hold, so it returns through SYSRET." : `It fails ${failed.join(", ")}, so it returns through IRET.`;
  const flagStr = (f: number) => `${hex(f)} (IF = ${ifSet(f) ? 1 : 0})`;
  return [
    {
      mode: "user", where: "syscall", file: "user code",
      cpu: [["CPL", "3"], ["RIP", `${insn} (syscall)`], ["RSP", `${user.rsp} (user stack)`], ["RFLAGS", flagStr(user.flags)], ["RAX", String(s.entry.orig_rax)], ["RCX", "user value"], ["R11", "user value"]],
      text: `User code puts the system call number, ${s.entry.orig_rax} for getpid, in RAX and executes SYSCALL. Nothing about this thread is saved on its kernel stack while it runs in user mode.`,
    },
    {
      mode: "kernel", where: "SYSCALL instruction", file: "processor",
      cpu: [["CPL", "0"], ["RIP", "entry_SYSCALL_64 (from MSR_LSTAR)"], ["RSP", `${user.rsp} (still the user stack)`], ["RFLAGS", flagStr(kflags)], ["RAX", String(s.entry.orig_rax)], ["RCX", after], ["R11", hex(user.flags)]],
      set: { CPL: "cpu", RIP: "cpu", RFLAGS: "cpu", RCX: "cpu", R11: "cpu" },
      text: `The processor copies the next RIP into RCX and RFLAGS into R11, clears the RFLAGS bits set in MSR_SYSCALL_MASK (${hex(syscallMask())}), including IF, and loads CS and RIP from MSRs. It writes nothing to memory and leaves RSP unchanged.`,
    },
    {
      mode: "kernel", where: "entry_SYSCALL_64", file: "arch/x86/entry/entry_64.S",
      cpu: [["CPL", "0"], ["RIP", "entry_SYSCALL_64"], ["RSP", "top of the thread's kernel stack"], ["RFLAGS", flagStr(kflags)], ["RAX", String(s.entry.orig_rax)], ["RCX", after], ["R11", hex(user.flags)]],
      set: { RSP: "entry" },
      text: "SWAPGS points GS at this CPU's per-CPU data. The entry code parks the user RSP in a per-CPU scratch slot and loads the top of the current thread's kernel stack. With page-table isolation it would also switch CR3; this CPU is not affected by Meltdown, so it does not.",
    },
    {
      mode: "kernel", where: "entry_SYSCALL_64", file: "arch/x86/entry/entry_64.S",
      cpu: [["CPL", "0"], ["RIP", "entry_SYSCALL_64"], ["RSP", "kernel stack − 40"], ["RFLAGS", flagStr(kflags)], ["RAX", String(s.entry.orig_rax)], ["RCX", after], ["R11", hex(user.flags)]],
      set: { RSP: "entry" },
      writes: [["ss", s.entry.ss, "entry"], ["sp", user.rsp, "entry"], ["flags", hex(user.flags), "entry"], ["cs", s.entry.cs, "entry"], ["ip", s.entry.rcx, "entry"]],
      text: "Five pushes build in software the frame that interrupt delivery pushes in hardware: user SS, the parked RSP, RFLAGS from R11, user CS, and RIP from RCX. IRET can return through this frame if SYSRET cannot be used.",
    },
    {
      mode: "kernel", where: "entry_SYSCALL_64", file: "arch/x86/entry/entry_64.S",
      cpu: [["CPL", "0"], ["RIP", "entry_SYSCALL_64"], ["RSP", `kernel stack − ${PT_REGS_BYTES}`], ["RFLAGS", flagStr(kflags)], ["RAX", String(s.entry.orig_rax)], ["RCX", "0 (cleared)"], ["R11", "0 (cleared)"]],
      set: { RSP: "entry", RCX: "entry", R11: "entry" },
      writes: [["orig_ax", String(s.entry.orig_rax), "entry"], ["dsd", "saved", "entry"], ["cx", s.entry.rcx, "entry"], ["ax", dec(s.entry.rax), "entry"], ["r8_10", "saved", "entry"], ["r11", s.entry.r11, "entry"], ["callee", "saved", "entry"]],
      text: `RAX goes to orig_ax. PUSH_AND_CLEAR_REGS saves the 15 general registers with ax = −ENOSYS (${dec(s.entry.rax)}) and zeroes most live ones. The ${PT_REGS_BYTES}-byte struct pt_regs is complete; ptrace read these values at the syscall-entry stop.`,
    },
    {
      mode: "kernel", where: "do_syscall_64 → __x64_sys_getpid", file: "arch/x86/entry/syscall_64.c",
      cpu: [["CPL", "0"], ["RIP", "__x64_sys_getpid"], ["RSP", "kernel stack (deeper)"], ["RFLAGS", "kernel value"], ["RAX", String(exit.rax)], ["RCX", "kernel value"], ["R11", "kernel value"]],
      set: { RIP: "kernel", RSP: "kernel", RAX: "kernel" },
      writes: [["ax", String(exit.rax), "kernel"]],
      text: `do_syscall_64 runs entry work (seccomp, ptrace, audit), checks ${s.entry.orig_rax} < NR_syscalls, clamps the index with array_index_nospec, and calls __x64_sys_getpid through x64_sys_call. The result, ${exit.rax}, is stored in pt_regs->ax.`,
    },
    {
      mode: "kernel", where: "do_syscall_64", file: "arch/x86/entry/syscall_64.c",
      cpu: [["CPL", "0"], ["RIP", "do_syscall_64"], ["RSP", `kernel stack − ${PT_REGS_BYTES}`], ["RFLAGS", "kernel value"], ["RAX", "1 (use SYSRET)"], ["RCX", "kernel value"], ["R11", "kernel value"]],
      set: { RIP: "kernel", RSP: "kernel", RAX: "kernel" },
      text: `Exit work delivers pending signals and reschedules if needed. Then do_syscall_64 checks the saved frame: ${checks.map((c) => c.name).join("; ")}. ${verdict}`,
    },
    {
      mode: "kernel", where: "syscall_return_via_sysret", file: "arch/x86/entry/entry_64.S",
      cpu: [["CPL", "0 → 3"], ["RIP", `${exit.rcx} (from RCX)`], ["RSP", `${exit.rsp} (user stack)`], ["RFLAGS", `${hex(h(exit.r11))} from R11 (IF = ${ifSet(h(exit.r11)) ? 1 : 0})`], ["RAX", String(exit.rax)], ["RCX", exit.rcx], ["R11", exit.r11]],
      set: { CPL: "cpu", RIP: "cpu", RFLAGS: "cpu", RSP: "entry", RAX: "entry", RCX: "entry", R11: "entry" },
      clear: ["ss", "sp", "flags", "cs", "ip", "orig_ax", "dsd", "cx", "ax", "r8_10", "r11", "callee"],
      text: "The entry code pops the registers, restores the user RSP and executes SWAPGS and SYSRETQ, which loads RIP from RCX and RFLAGS from R11 and returns to CPL 3. The frame's memory is free for the next entry.",
    },
    {
      mode: "user", where: "after syscall", file: "user code",
      cpu: [["CPL", "3"], ["RIP", `${after} (next instruction)`], ["RSP", `${s.exit.rsp} (user stack)`], ["RFLAGS", flagStr(h(s.userAfter.r11))], ["RAX", String(s.userAfter.rax)], ["RCX", s.userAfter.rcx], ["R11", s.userAfter.r11]],
      text: `User code continues with the PID, ${s.userAfter.rax}, in RAX. RCX and R11 hold the return address and the old RFLAGS, which is why the system call ABI treats them as clobbered. A whole round trip took ${ns(COST.getpid.median)} on this VM, against ${ns(COST.call.median)} for a function call.`,
    },
  ];
}

function faultOps(): Op[] {
  const f = RECORD.fault;
  const uc = f.ucontext;
  const err = h(uc.err);
  const bits = pfErrorBits(err);
  const userFlags = 0x246; // RFLAGS in the loop; the saved image adds RF
  const flags = h(uc.eflags);
  const frameBytes = h(uc.rsp) - h(f.ucontextAddr);
  const restored = sysretChecks({ ip: h(uc.rip), cx: Number.NaN, r11: Number.NaN, flags, cs: h(uc.cs), ss: USER_DS });
  const rfBlocks = !restored.find((c) => c.name === "RF and TF clear")!.ok;
  const fault = COST.segv_retry.median;
  const mp = COST.mprotect2.median;
  return [
    {
      mode: "user", where: "movb $42, (page)", file: "user code",
      cpu: [["CPL", "3"], ["RIP", `${f.faultInsn} (the store)`], ["RSP", `${f.rspBefore} (user stack)`], ["RFLAGS", hex(userFlags)], ["CR2", "previous fault"]],
      text: `The store's target, ${f.page}, lies in a read-only mapping. An earlier read mapped the page to the shared zero page, so its page-table entry is present with R/W = 0.`,
    },
    {
      mode: "user", where: "movb $42, (page)", file: "processor (MMU)",
      cpu: [["CPL", "3"], ["RIP", `${f.faultInsn} (the store)`], ["RSP", `${f.rspBefore} (user stack)`], ["RFLAGS", hex(userFlags)], ["CR2", uc.cr2]],
      set: { CR2: "cpu" },
      text: `The page walk finds R/W = 0 and raises a page fault (#PF, vector ${uc.trapno}) before the store changes memory. The processor writes the address to CR2 and forms error code ${uc.err}: ${bits.join(", ")} (present, write, user mode).`,
    },
    {
      mode: "kernel", where: `IDT vector ${uc.trapno} → asm_exc_page_fault`, file: "processor",
      cpu: [["CPL", "0"], ["RIP", "asm_exc_page_fault"], ["RSP", "per-CPU entry stack − 48"], ["RFLAGS", "kernel value (IF = 0)"], ["CR2", uc.cr2]],
      set: { CPL: "cpu", RIP: "cpu", RSP: "cpu", RFLAGS: "cpu" },
      writes: [["ss", hex(USER_DS), "cpu"], ["sp", uc.rsp, "cpu"], ["flags", uc.eflags, "cpu"], ["cs", uc.cs, "cpu"], ["ip", uc.rip, "cpu"], ["orig_ax", uc.err, "cpu"]],
      text: `The gate raises CPL to 0, so the processor loads RSP from the TSS (a per-CPU entry stack) and pushes SS, RSP, RFLAGS, CS, RIP and the error code. It sets RF in the saved RFLAGS (${uc.eflags}) and clears IF.`,
    },
    {
      mode: "kernel", where: "error_entry → sync_regs", file: "arch/x86/entry/entry_64.S",
      cpu: [["CPL", "0"], ["RIP", "error_entry"], ["RSP", `kernel stack − ${PT_REGS_BYTES}`], ["RFLAGS", "kernel value (IF = 0)"], ["CR2", uc.cr2]],
      set: { RIP: "entry", RSP: "entry" },
      writes: [["gprs", "saved", "entry"]],
      text: `error_entry pushes the 15 general registers under the hardware frame, the same ${PT_REGS_BYTES}-byte struct pt_regs a system call builds, with the error code where orig_ax sits. After SWAPGS, sync_regs copies it to the top of the thread's kernel stack.`,
    },
    {
      mode: "kernel", where: "exc_page_fault → do_user_addr_fault", file: "arch/x86/mm/fault.c",
      cpu: [["CPL", "0"], ["RIP", "do_user_addr_fault"], ["RSP", "kernel stack (deeper)"], ["RFLAGS", "kernel value (IF = 1)"], ["CR2", uc.cr2]],
      set: { RIP: "kernel", RSP: "kernel", RFLAGS: "kernel" },
      text: "The handler reads CR2, finds the VMA that covers the address, and sees a write to a mapping without write permission: an access error, not a missing page. It queues SIGSEGV with code SEGV_ACCERR and leaves the page tables unchanged.",
    },
    {
      mode: "kernel", where: "arch_do_signal_or_restart → setup_rt_frame", file: "arch/x86/kernel/signal_64.c",
      cpu: [["CPL", "0"], ["RIP", "setup_rt_frame"], ["RSP", `kernel stack − ${PT_REGS_BYTES}`], ["RFLAGS", "kernel value"], ["CR2", uc.cr2]],
      set: { RIP: "kernel", RSP: "kernel" },
      writes: [
        ["uc_rip", uc.rip, "kernel"], ["uc_rsp", uc.rsp, "kernel"], ["uc_eflags", uc.eflags, "kernel"],
        ["uc_trapno", String(uc.trapno), "kernel"], ["uc_err", uc.err, "kernel"], ["uc_cr2", uc.cr2, "kernel"],
        ["ip", "on_segv", "kernel"], ["sp", "signal frame", "kernel"],
      ],
      text: `Before returning, the kernel builds a signal frame on the user stack, ${frameBytes.toLocaleString("en-US")} bytes below the interrupted RSP: a ucontext with the saved registers, trap number, error code and CR2, plus the vector registers. It points pt_regs at the handler.`,
    },
    {
      mode: "user", where: "on_segv (signal handler)", file: "user code",
      cpu: [["CPL", "3"], ["RIP", "on_segv"], ["RSP", "signal frame (user stack)"], ["RFLAGS", "handler value"], ["CR2", uc.cr2]],
      set: { CPL: "cpu", RIP: "cpu", RSP: "cpu", RFLAGS: "cpu" },
      clear: ["ss", "sp", "flags", "cs", "ip", "orig_ax", "gprs"],
      text: `IRET enters the handler in user mode, an upcall. The handler reads trap ${uc.trapno}, error ${uc.err} and CR2 from its ucontext, calls mprotect to make the page writable (a system call of its own), and returns to the C library's restorer, which calls rt_sigreturn.`,
    },
    {
      mode: "kernel", where: "rt_sigreturn", file: "arch/x86/kernel/signal_64.c",
      cpu: [["CPL", "0"], ["RIP", "__x64_sys_rt_sigreturn"], ["RSP", `kernel stack − ${PT_REGS_BYTES}`], ["RFLAGS", "kernel value"], ["CR2", uc.cr2]],
      set: { CPL: "cpu", RIP: "kernel", RSP: "entry" },
      writes: [["ss", hex(USER_DS), "kernel"], ["sp", uc.rsp, "kernel"], ["flags", uc.eflags, "kernel"], ["cs", uc.cs, "kernel"], ["ip", uc.rip, "kernel"], ["orig_ax", "−1", "kernel"], ["gprs", "restored", "kernel"]],
      clear: ["uc_rip", "uc_rsp", "uc_eflags", "uc_trapno", "uc_err", "uc_cr2"],
      text: `rt_sigreturn copies the saved registers from the ucontext back into pt_regs, so RIP again names the store.${rfBlocks ? " RF is still set in RFLAGS, which rules out SYSRET, so the return uses IRET." : ""}`,
    },
    {
      mode: "user", where: "movb $42, (page)", file: "user code",
      cpu: [["CPL", "3"], ["RIP", `${uc.rip} (the store, again)`], ["RSP", `${uc.rsp} (user stack)`], ["RFLAGS", `${hex(flags)} (RF = 1 until the store completes)`], ["CR2", uc.cr2]],
      set: { CPL: "cpu", RIP: "cpu", RSP: "cpu", RFLAGS: "cpu" },
      clear: ["ss", "sp", "flags", "cs", "ip", "orig_ax", "gprs"],
      text: `The store executes again and succeeds; the byte reads ${f.byteAfterRetry}. Fault, signal, handler and retry took ${ns(fault)} per round on this VM, of which the two mprotect calls took ${ns(mp)}.`,
    },
  ];
}

/** The steps of a preset, each with its frame after that step's writes. */
export function steps(key: PresetKey): Step[] {
  const ops = key === "syscall" ? syscallOps() : faultOps();
  const values = new Map<string, { value: string; who: Who }>();
  return ops.map((op) => {
    for (const k of op.clear ?? []) values.delete(k);
    const fresh = new Set<string>();
    for (const [k, v, who] of op.writes ?? []) {
      values.set(k, { value: v, who });
      fresh.add(k);
    }
    const regions = REGION_SLOTS[key].map((r) => ({
      title: r.title,
      slots: r.slots.map(([k, label]) => {
        const v = values.get(k);
        return { key: k, label, value: v?.value ?? null, who: v?.who ?? null, fresh: fresh.has(k) };
      }),
    }));
    const cpu = op.cpu.map(([name, value]) => ({ name, value, who: op.set?.[name] ?? null }));
    return { mode: op.mode, where: op.where, file: op.file, cpu, regions, text: op.text };
  });
}
