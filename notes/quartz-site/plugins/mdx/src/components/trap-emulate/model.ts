// Four ways to run a 32-bit x86 guest kernel's interrupt-flag code under a
// VMM, simulated one instruction at a time. No DOM access, so the tests and
// render.ts run it in Node.
//
// The guest code is the local_irq_save / local_irq_restore pattern:
//   pushf; pop eax; cli; <critical section>; push eax; popf
// Each strategy runs it with its own rules:
//   trap  Trap-and-emulate on pre-VT x86. The guest kernel runs at CPL 1 with
//         IOPL 0. cli and sti at CPL > IOPL raise #GP, which the VMM handles
//         by emulating them on its virtual IF. pushf does not trap and pushes
//         the real EFLAGS. popf at CPL > IOPL does not trap and leaves IF
//         unchanged (Intel SDM, POPF: "If the CPL is greater than IOPL, the IF
//         flag is not modified and no exception is generated").
//   bt    Binary translation (VMware, 1999). The VMM translates each basic
//         block before it runs: sensitive instructions become code on the
//         virtual IF in VMM memory, innocuous ones are copied unchanged.
//   pv    Paravirtualization (Xen, 2003). The guest kernel's source is changed
//         to use evtchn_upcall_mask in the vcpu_info page shared with Xen
//         (mask = 1: event delivery off). The replacement code follows Linux's
//         arch/x86/xen/xen-asm.S as of v5.10 (xen_save_fl_direct, xen_irq_disable_direct,
//         xen_restore_fl_direct; later kernels dropped the restore_fl PV op).
//         No event is ever pending in this model.
//   vtx   Hardware assist (Intel VT-x, 2005). The guest kernel runs unmodified
//         at ring 0 in VMX non-root mode, on its own RFLAGS held by the CPU.
//         None of these instructions cause a VM exit; with external-interrupt
//         exiting set, host interrupts exit whatever the guest's IF.
//
// The physical IF stays 1 under trap, bt and pv: the VMM must keep taking
// its own timer interrupts. Every strategy also runs a bare-metal copy of the
// same code, whose IF is what the guest kernel intends.

export const STRATEGIES = ["trap", "bt", "pv", "vtx"] as const;
export type Strategy = (typeof STRATEGIES)[number];

export const STRATEGY_INFO: Record<Strategy, { short: string; label: string }> = {
  trap: { short: "Trap-and-emulate", label: "Trap-and-emulate on pre-VT x86" },
  bt: { short: "Binary translation", label: "Binary translation (VMware, 1999)" },
  pv: { short: "Paravirtualization", label: "Paravirtualization (Xen, 2003)" },
  vtx: { short: "VT-x", label: "Hardware assist (Intel VT-x, 2005)" },
};

export const strategyKey = (p: unknown): Strategy =>
  typeof p === "string" && (STRATEGIES as readonly string[]).includes(p) ? (p as Strategy) : "trap";

export type Op = "pushf" | "pop" | "cli" | "sti" | "mov" | "push" | "popf";

export interface Instr {
  op: Op;
  text: string;
}

export const I: Record<Op, Instr> = {
  pushf: { op: "pushf", text: "pushf" },
  pop: { op: "pop", text: "pop eax" },
  cli: { op: "cli", text: "cli" },
  sti: { op: "sti", text: "sti" },
  mov: { op: "mov", text: "mov [shared], ebx" },
  push: { op: "push", text: "push eax" },
  popf: { op: "popf", text: "popf" },
};

/** The sequence the figure steps through. */
export const SEQUENCE: Instr[] = [I.pushf, I.pop, I.cli, I.mov, I.push, I.popf];

/** EFLAGS.IF is bit 9; bit 1 is reserved and always reads 1. Other flags are left out. */
export const IF_BIT = 0x200;
export const flagsWord = (ifv: number): number => 0x002 | (ifv ? IF_BIT : 0);
export const ifOf = (word: number): 0 | 1 => ((word & IF_BIT) !== 0 ? 1 : 0);

export interface StepState {
  /** 0 is the state before the first instruction. */
  index: number;
  instr: Instr | null;
  /** IF the same code would leave on bare metal: what the guest kernel intends. */
  intent: 0 | 1;
  /** The VMM's record of the guest's IF (pv: not upcall_mask; vtx: the guest's RFLAGS.IF). */
  vIF: 0 | 1;
  /** The physical IF (vtx: the guest's RFLAGS.IF in non-root mode). */
  hwIF: 0 | 1;
  /** Traps into the VMM (vtx: VM exits). */
  traps: number;
  /** Basic blocks the VMM translated (bt only). */
  blocks: number;
  trapped: boolean;
  /** This step ran the first instruction of a block the VMM had to translate first. */
  translatedNow: boolean;
  /** The word pushf put on the stack (pv: the IF-form value the save code built). */
  pushed?: number;
  /** The word popf consumed (pv: eax as the restore code reads it). */
  popped?: number;
  eax: number;
  /** pv only: evtchn_upcall_mask after the step. */
  mask?: number;
  /** Which explanation fits this step; render.ts holds the sentences. */
  key: string;
}

/**
 * The paravirtualized kernel replaces local_irq_save and local_irq_restore
 * as wholes, so under pv every pushf must be followed by pop eax and every
 * popf preceded by push eax.
 */
export function checkPvShape(seq: Instr[]): void {
  seq.forEach((x, i) => {
    if (x.op === "pushf" && seq[i + 1]?.op !== "pop") throw new Error(`pv: pushf at ${i} is not followed by pop eax`);
    if (x.op === "pop" && seq[i - 1]?.op !== "pushf") throw new Error(`pv: pop eax at ${i} does not follow pushf`);
    if (x.op === "popf" && seq[i - 1]?.op !== "push") throw new Error(`pv: popf at ${i} does not follow push eax`);
    if (x.op === "push" && seq[i + 1]?.op !== "popf") throw new Error(`pv: push eax at ${i} is not followed by popf`);
  });
}

/**
 * Runs the first `steps` instructions of `sequence` under a strategy and
 * returns the state before the first instruction and after each one.
 */
export function run(strategy: Strategy, steps: number = SEQUENCE.length, sequence: Instr[] = SEQUENCE): StepState[] {
  if (strategy === "pv") checkPvShape(sequence);
  const n = Math.max(0, Math.min(steps, sequence.length));

  // Bare metal: the guest kernel's intent.
  let nIF: 0 | 1 = 1;
  let nEax = 0;
  const nStack: number[] = [];

  // The virtualized machine.
  let vIF: 0 | 1 = 1;
  let hwIF: 0 | 1 = 1;
  let gIF: 0 | 1 = 1; // vtx: the guest's RFLAGS.IF
  let mask = 0; // pv
  let ah = 0; // pv: save code's scratch
  let eax = 0;
  const stack: number[] = [];
  let traps = 0;
  let blocks = 0;

  const snapshot = (index: number, instr: Instr | null, extra: Partial<StepState>): StepState => {
    const v: 0 | 1 = strategy === "pv" ? (mask ? 0 : 1) : strategy === "vtx" ? gIF : vIF;
    const h: 0 | 1 = strategy === "vtx" ? gIF : hwIF;
    return {
      index,
      instr,
      intent: nIF,
      vIF: v,
      hwIF: h,
      traps,
      blocks,
      trapped: false,
      translatedNow: false,
      eax,
      ...(strategy === "pv" ? { mask } : {}),
      key: "start",
      ...extra,
    };
  };

  const out: StepState[] = [snapshot(0, null, {})];

  for (let i = 0; i < n; i++) {
    const x = sequence[i];

    // Bare metal first.
    if (x.op === "pushf") nStack.push(flagsWord(nIF));
    else if (x.op === "pop") nEax = nStack.pop() ?? 0;
    else if (x.op === "cli") nIF = 0;
    else if (x.op === "sti") nIF = 1;
    else if (x.op === "push") nStack.push(nEax);
    else if (x.op === "popf") nIF = ifOf(nStack.pop() ?? 0);

    let trapped = false;
    let translatedNow = false;
    let pushed: number | undefined;
    let popped: number | undefined;
    let key = `${strategy}:${x.op}`;

    if (strategy === "trap") {
      if (x.op === "pushf") {
        pushed = flagsWord(hwIF);
        stack.push(pushed);
        if (ifOf(pushed) !== nIF) key += ":leak";
      } else if (x.op === "pop") eax = stack.pop() ?? 0;
      else if (x.op === "push") stack.push(eax);
      else if (x.op === "cli" || x.op === "sti") {
        trapped = true;
        traps += 1;
        vIF = x.op === "cli" ? 0 : 1;
      } else if (x.op === "popf") {
        popped = stack.pop() ?? 0;
        // CPL > IOPL: IF is not modified and nothing traps.
        key += ifOf(popped) !== vIF ? ":lost" : ":same";
      }
    } else if (strategy === "bt") {
      if (i === 0) {
        blocks += 1;
        translatedNow = true;
      }
      if (x.op === "pushf") {
        pushed = (flagsWord(hwIF) & ~IF_BIT) | (vIF ? IF_BIT : 0);
        stack.push(pushed);
      } else if (x.op === "pop") eax = stack.pop() ?? 0;
      else if (x.op === "push") stack.push(eax);
      else if (x.op === "cli") vIF = 0;
      else if (x.op === "sti") vIF = 1;
      else if (x.op === "popf") {
        popped = stack.pop() ?? 0;
        vIF = ifOf(popped);
      }
    } else if (strategy === "pv") {
      if (x.op === "pushf") ah = mask === 0 ? 1 : 0; // test mask; setz ah
      else if (x.op === "pop") {
        eax = (ah + ah) << 8; // add ah, ah: IF (bit 9) set when the mask was clear
        pushed = eax;
      } else if (x.op === "cli") mask = 1;
      else if (x.op === "sti") mask = 0; // then test pending: none
      else if (x.op === "popf") {
        popped = eax;
        mask = ifOf(eax) ? 0 : 1; // test eax, IF; setz mask
        key += mask === 0 ? ":unmask" : ":masked";
      }
    } else {
      if (x.op === "pushf") {
        pushed = flagsWord(gIF);
        stack.push(pushed);
      } else if (x.op === "pop") eax = stack.pop() ?? 0;
      else if (x.op === "push") stack.push(eax);
      else if (x.op === "cli") gIF = 0;
      else if (x.op === "sti") gIF = 1;
      else if (x.op === "popf") {
        popped = stack.pop() ?? 0;
        gIF = ifOf(popped);
      }
    }

    out.push(snapshot(i + 1, x, { trapped, translatedNow, pushed, popped, key }));
  }
  return out;
}

export interface RunsAs {
  /** true: the lines are instructions; false: a note on what the CPU does. */
  code: boolean;
  lines: string[];
}

/** What each guest instruction becomes, or what the CPU does with it, under a strategy. */
export function runsAs(strategy: Strategy, op: Op): RunsAs {
  const same = I[op].text;
  if (strategy === "trap") {
    const notes: Record<Op, string> = {
      pushf: "no trap; pushes the real EFLAGS",
      pop: "runs directly",
      cli: "#GP, trap to VMM; VMM sets vIF = 0",
      sti: "#GP, trap to VMM; VMM sets vIF = 1",
      mov: "runs directly",
      push: "runs directly",
      popf: "no trap; IF silently left unchanged",
    };
    return { code: false, lines: [notes[op]] };
  }
  if (strategy === "bt") {
    const code: Record<Op, string[]> = {
      pushf: ["pushf", "merge vcpu.vIF into IF of [esp]"],
      pop: [same],
      cli: ["mov byte [vcpu.vIF], 0"],
      sti: ["mov byte [vcpu.vIF], 1"],
      mov: [same],
      push: [same],
      popf: ["call vmm_popf"],
    };
    return { code: true, lines: code[op] };
  }
  if (strategy === "pv") {
    const code: Record<Op, string[]> = {
      pushf: ["test byte [vcpu_info.upcall_mask], 0xff", "setz ah"],
      pop: ["add ah, ah"],
      cli: ["mov byte [vcpu_info.upcall_mask], 1"],
      sti: ["mov byte [vcpu_info.upcall_mask], 0", "test pending; hypercall if set"],
      mov: [same],
      push: ["(removed: flags stay in eax)"],
      popf: ["test eax, 0x200", "setz [vcpu_info.upcall_mask]", "if unmasked and pending: hypercall"],
    };
    return { code: true, lines: code[op] };
  }
  const notes: Record<Op, string> = {
    pushf: "runs natively; pushes guest RFLAGS",
    pop: "runs natively",
    cli: "runs natively; clears guest IF",
    sti: "runs natively; sets guest IF",
    mov: "runs natively",
    push: "runs natively",
    popf: "runs natively; restores guest IF",
  };
  return { code: false, lines: [notes[op]] };
}

export const COLUMN_HEAD: Record<Strategy, string> = {
  trap: "On the CPU at CPL 1, IOPL 0",
  bt: "Translated code the CPU runs",
  pv: "Xen guest kernel source",
  vtx: "On the CPU in VMX non-root mode",
};

export const hex = (v: number): string => "0x" + v.toString(16).padStart(3, "0");
