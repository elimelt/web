// Register values recorded on a Linux 6.18 KVM guest (Intel Xeon, model 173)
// by trapframe.c, and the timing summary of trapcost.c, both in
// content/systems/operating-systems/kernels-and-processes/2-the-kernel-abstraction-experiments/.
// The test checks these against trapframe.json and trapcost.tsv there.

export const RECORD = {
  syscall: {
    pid: 10207,
    afterSyscall: "0x5619791ef862",
    // What user code saw after SYSCALL returned.
    userAfter: { rax: 10207, rcx: "0x5619791ef862", r11: "0x246", rflagsBefore: "0x246" },
    // struct pt_regs read with PTRACE_GETREGS at the syscall-entry and -exit stops.
    entry: { orig_rax: 39, rax: -38, rip: "0x5619791ef862", rcx: "0x5619791ef862", r11: "0x246", eflags: "0x246", cs: "0x33", ss: "0x2b", rsp: "0x7ffc417ae670" },
    exit: { orig_rax: 39, rax: 10207, rip: "0x5619791ef862", rcx: "0x5619791ef862", r11: "0x246", eflags: "0x246", cs: "0x33", ss: "0x2b", rsp: "0x7ffc417ae670" },
  },
  fault: {
    page: "0x7f0e28fef000",
    faultInsn: "0x5619791ef2f0",
    rspBefore: "0x7ffc417ae990",
    // The handler's ucontext, which the kernel filled from pt_regs.
    ucontext: { trapno: 14, err: "0x7", cr2: "0x7f0e28fef000", rip: "0x5619791ef2f0", rsp: "0x7ffc417ae990", eflags: "0x10246", cs: "0x33" },
    ucontextAddr: "0x7ffc417adc40",
    byteAfterRetry: 42,
  },
} as const;

/** Nanoseconds per operation over 15 interleaved runs: median, min, max. */
export const COST = {
  call: { median: 1.023, min: 0.991, max: 1.071 },
  getpid: { median: 60.692, min: 58.518, max: 72.395 },
  segv_retry: { median: 2952.922, min: 2802.732, max: 3072.195 },
  mprotect2: { median: 1611.226, min: 1518.895, max: 2003.826 },
} as const;
