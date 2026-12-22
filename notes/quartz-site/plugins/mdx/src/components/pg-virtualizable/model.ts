// A toy instruction set for Popek and Goldberg's virtualization theorem. Each
// instruction is a pure function on a small machine state. Which instructions
// are sensitive is derived from those functions, not listed by hand, and a
// guest kernel is run twice: natively at ring 0, and deprivileged at ring 3
// under a trap-and-emulate VMM that keeps the guest's configuration in a
// virtual copy. Which instructions trap in user mode is the reader's choice.
//
// The semantics follow 32-bit x86 where x86 has the instruction. popf at
// CPL > IOPL (IOPL = 0 here) pops the flags but leaves IF unchanged without a
// fault; pushf pushes the real IF; smsw and sgdt read CR0's low word and the
// GDT base. hlt counts as one wait for an interrupt, and out writes the
// console's data register.

/** The machine configuration: what the VMM must virtualize. */
export interface Config {
  IF: number;
  CR3: number;
  GDTR: number;
  MSW: number;
  /** Times the processor halted to wait for an interrupt. */
  waits: number;
  /** The last byte written to the console. */
  dev: number;
}

export const CONFIG_FIELDS = ["IF", "CR3", "GDTR", "MSW", "waits", "dev"] as const;
export type Field = (typeof CONFIG_FIELDS)[number];

export interface State extends Config {
  CPL: number;
  eax: number;
  stack: number[];
}

export type OpName = "popf" | "pushf" | "cli" | "sti" | "movcr3" | "smsw" | "sgdt" | "lgdt" | "hlt" | "out" | "mov";

export interface OpDef {
  name: OpName;
  /** Assembly text; "imm" is replaced by the operand. */
  asm: string;
  run: (s: State, arg: number) => State;
  /** Whether 32-bit x86 (IOPL 0) raises a fault for it at user privilege. */
  x86Traps: boolean;
}

const pop = (stack: number[]): [number, number[]] => (stack.length ? [stack[stack.length - 1], stack.slice(0, -1)] : [0, stack]);

export const OPS: OpDef[] = [
  {
    name: "popf",
    asm: "popf",
    x86Traps: false,
    run: (s) => {
      const [v, stack] = pop(s.stack);
      return { ...s, stack, IF: s.CPL === 0 ? v & 1 : s.IF };
    },
  },
  { name: "pushf", asm: "pushf", x86Traps: false, run: (s) => ({ ...s, stack: [...s.stack, s.IF] }) },
  { name: "cli", asm: "cli", x86Traps: true, run: (s) => ({ ...s, IF: 0 }) },
  { name: "sti", asm: "sti", x86Traps: true, run: (s) => ({ ...s, IF: 1 }) },
  { name: "movcr3", asm: "mov cr3, eax", x86Traps: true, run: (s) => ({ ...s, CR3: s.eax }) },
  { name: "smsw", asm: "smsw eax", x86Traps: false, run: (s) => ({ ...s, eax: s.MSW }) },
  { name: "sgdt", asm: "sgdt eax", x86Traps: false, run: (s) => ({ ...s, eax: s.GDTR }) },
  { name: "lgdt", asm: "lgdt eax", x86Traps: true, run: (s) => ({ ...s, GDTR: s.eax }) },
  { name: "hlt", asm: "hlt", x86Traps: true, run: (s) => ({ ...s, waits: s.waits + 1 }) },
  { name: "out", asm: "out dx, eax", x86Traps: true, run: (s) => ({ ...s, dev: s.eax & 0xff }) },
  { name: "mov", asm: "mov eax, imm", x86Traps: false, run: (s, arg) => ({ ...s, eax: arg }) },
];

export const OP: Record<OpName, OpDef> = Object.fromEntries(OPS.map((o) => [o.name, o])) as Record<OpName, OpDef>;

export type Traps = Record<OpName, boolean>;

export const x86Traps = (): Traps => Object.fromEntries(OPS.map((o) => [o.name, o.x86Traps])) as Traps;

// ---- Sensitivity, derived from the semantics by probing.

export interface Sensitivity {
  /** Can change the configuration. */
  control: boolean;
  /** Its effect on anything other than a config field it writes depends on the configuration or the mode. */
  behavior: boolean;
}

const PROBE_VALUES: Record<Field | "CPL", number[]> = {
  IF: [0, 1],
  CR3: [0x1000, 0x9000],
  GDTR: [0x0800, 0xf000],
  MSW: [0x0011, 0x0031],
  waits: [0, 2],
  dev: [0x00, 0x41],
  CPL: [0, 3],
};

function* probes(): Generator<State> {
  for (const IF of PROBE_VALUES.IF)
    for (const CPL of PROBE_VALUES.CPL)
      for (const eax of [0x2000, 0x41])
        for (const stack of [[], [0], [1]])
          for (const k of [0, 1])
            yield {
              IF,
              CPL,
              eax,
              stack,
              CR3: PROBE_VALUES.CR3[k],
              GDTR: PROBE_VALUES.GDTR[1 - k],
              MSW: PROBE_VALUES.MSW[k],
              waits: PROBE_VALUES.waits[k],
              dev: PROBE_VALUES.dev[1 - k],
            };
}

const sameStack = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

export function sensitivity(op: OpDef): Sensitivity {
  let control = false;
  let behavior = false;
  for (const s of probes()) {
    const out = op.run(s, 0x41);
    if (CONFIG_FIELDS.some((f) => out[f] !== s[f])) control = true;
    // Change one config field or the mode. Everything except that field
    // itself must come out the same unless the instruction is behaviour-sensitive.
    for (const y of [...CONFIG_FIELDS, "CPL"] as const) {
      const alt = PROBE_VALUES[y].find((v) => v !== s[y])!;
      const s2 = { ...s, [y]: alt } as State;
      const out2 = op.run(s2, 0x41);
      if (out.eax !== out2.eax || !sameStack(out.stack, out2.stack)) behavior = true;
      for (const x of CONFIG_FIELDS) if (x !== y && out[x] !== out2[x]) behavior = true;
    }
  }
  return { control, behavior };
}

export const SENSITIVITY: Record<OpName, Sensitivity> = Object.fromEntries(OPS.map((o) => [o.name, sensitivity(o)])) as Record<OpName, Sensitivity>;
export const isSensitive = (name: OpName) => SENSITIVITY[name].control || SENSITIVITY[name].behavior;

/** Sensitive instructions that do not trap: empty exactly when Theorem 1 applies. */
export const offending = (traps: Traps): OpName[] => OPS.filter((o) => isSensitive(o.name) && !traps[o.name]).map((o) => o.name);

// ---- Running a guest kernel.

export interface Instr {
  op: OpName;
  arg?: number;
}

export const GUEST_INIT: State = { IF: 0, CPL: 0, CR3: 0x1000, GDTR: 0x0800, MSW: 0x0011, waits: 0, dev: 0, eax: 0, stack: [] };
/** The host's real configuration while the guest runs: the VMM's page table and GDT, interrupts on. */
export const HOST_INIT: Config = { IF: 1, CR3: 0x9000, GDTR: 0xf000, MSW: 0x0031, waits: 0, dev: 0 };

export const GUEST: Instr[] = [
  { op: "mov", arg: 0x2000 },
  { op: "movcr3" },
  { op: "mov", arg: 0x0700 },
  { op: "lgdt" },
  { op: "sgdt" },
  { op: "smsw" },
  { op: "sti" },
  { op: "pushf" },
  { op: "cli" },
  { op: "pushf" },
  { op: "mov", arg: 0x41 },
  { op: "out" },
  { op: "popf" },
  { op: "popf" },
  { op: "hlt" },
];

export const COMMENTS = [
  "new page table",
  "",
  "new descriptor table",
  "",
  "read it back",
  "protected mode?",
  "enable interrupts",
  "save flags",
  "",
  "nested save",
  "'A'",
  "to the console",
  "restore inner",
  "restore outer",
  "wait for interrupt",
];

export const asmText = (i: Instr): string => OP[i.op].asm.replace("imm", `0x${(i.arg ?? 0).toString(16)}`);

const configOf = (s: State | Config): Config => ({ IF: s.IF, CR3: s.CR3, GDTR: s.GDTR, MSW: s.MSW, waits: s.waits, dev: s.dev });

export interface Step {
  instr: Instr;
  native: State;
  /** What the guest sees under the VMM: the virtual configuration at ring 0, with the real registers and stack. */
  guest: State;
  /** The real machine under the VMM. */
  real: State;
  trapped: boolean;
  /** Fields where the guest's view differs from the native run after this step. */
  diverged: (Field | "eax" | "stack")[];
  /** Real config fields that no longer hold the host's values: the guest changed real state. */
  escaped: Field[];
}

export interface Run {
  steps: Step[];
  traps: number;
  firstDivergence: number;
}

export function run(program: Instr[], traps: Traps, guestInit: State = GUEST_INIT, host: Config = HOST_INIT): Run {
  let native: State = { ...guestInit, stack: [...guestInit.stack], CPL: 0 };
  let virt: Config = configOf(guestInit);
  let real: State = { ...host, CPL: 3, eax: guestInit.eax, stack: [...guestInit.stack] };
  const steps: Step[] = [];
  let count = 0;
  let first = -1;
  program.forEach((instr, i) => {
    const op = OP[instr.op];
    const arg = instr.arg ?? 0;
    native = op.run(native, arg);
    const trapped = traps[instr.op];
    if (trapped) {
      count += 1;
      const emulated = op.run({ ...virt, CPL: 0, eax: real.eax, stack: real.stack }, arg);
      virt = configOf(emulated);
      real = { ...real, eax: emulated.eax, stack: emulated.stack };
    } else {
      real = op.run(real, arg);
    }
    const guest: State = { ...virt, CPL: 0, eax: real.eax, stack: real.stack };
    const diverged: Step["diverged"] = CONFIG_FIELDS.filter((f) => guest[f] !== native[f]);
    if (guest.eax !== native.eax) diverged.push("eax");
    if (!sameStack(guest.stack, native.stack)) diverged.push("stack");
    const escaped = CONFIG_FIELDS.filter((f) => real[f] !== host[f]);
    if (first < 0 && (diverged.length || escaped.length)) first = i;
    steps.push({ instr, native, guest, real, trapped, diverged, escaped });
  });
  return { steps, traps: count, firstDivergence: first };
}

/** True when the deprivileged run is indistinguishable from the native one and the host kept control. */
export const equivalent = (r: Run): boolean => r.firstDivergence < 0;
