// A TLB shootdown on four CPUs, following the rules of Linux 6.18 on x86-64
// with PCIDs (arch/x86/mm/tlb.c). CPU 0 runs a thread of process P and
// unmaps P's page X. Each other CPU starts in one of three states:
//
//   "P"     runs a thread of P, so it may use its cached copy of X at any time
//   "lazy"  is idle in lazy TLB mode with P's page tables still loaded
//   "Q"     runs process Q; its TLB still holds P's entries under P's PCID
//
// The initiator clears the PTE and raises P's TLB generation, invalidates its
// own entry, and interrupts only the CPUs that run P and are not lazy
// (should_flush_tlb). Every other CPU catches up when it next loads P: its
// recorded generation for P is behind, so it flushes all of P's PCID
// (switch_mm_irqs_off, choose_new_asid). The case in which munmap frees page
// tables, where lazy CPUs are interrupted too, is not modelled.
//
// build() returns every frame of the sequence, so the client only indexes
// into it. Nothing here touches the DOM.

export type Remote = "P" | "lazy" | "Q";
export const REMOTES: Remote[] = ["P", "lazy", "Q"];
export const REMOTE_LABEL: Record<Remote, string> = { P: "Runs P", lazy: "Idle, lazy", Q: "Runs Q" };

export type Mm = "P" | "Q";
export type Page = "A" | "X" | "B";
export interface Entry {
  mm: Mm;
  page: Page;
}

export type Status =
  | "initiator"
  | "running"
  | "lazy"
  | "other"
  | "waiting"
  | "ipi"
  | "acked"
  | "skip-lazy"
  | "skip-other"
  | "flushed"
  | "returned";

export interface Cpu {
  /** What the CPU has loaded now: P running, P loaded lazily, or Q. */
  loaded: Remote;
  tlb: Entry[];
  /** The generation of P's page tables this CPU's copy of P's PCID reflects. */
  gen: number;
  status: Status;
}

export interface Frame {
  text: string;
  cpus: Cpu[];
  /** Whether X's page-table entry is still present. */
  ptePresent: boolean;
  /** X's physical frame: mapped, unmapped but not yet reusable, or free. */
  frame: "mapped" | "held" | "free";
  tlbGen: number;
  ipis: number;
  /** CPUs skipped by the shootdown that flush when they next load P. */
  deferred: number;
}

export const PRESETS: Record<string, Remote[]> = {
  mixed: ["P", "lazy", "Q"],
  "all-running": ["P", "P", "P"],
  "none-running": ["lazy", "Q", "Q"],
};

export function presetKey(v: unknown): string {
  return typeof v === "string" && v in PRESETS ? v : "mixed";
}

export function isRemote(v: unknown): v is Remote {
  return v === "P" || v === "lazy" || v === "Q";
}

const START_STATUS: Record<Remote, Status> = { P: "running", lazy: "lazy", Q: "other" };

function startTlb(r: Remote | "init"): Entry[] {
  if (r === "Q") return [{ mm: "Q", page: "B" }, { mm: "P", page: "X" }];
  if (r === "lazy") return [{ mm: "P", page: "X" }];
  return [{ mm: "P", page: "A" }, { mm: "P", page: "X" }];
}

const clone = (cpus: Cpu[]): Cpu[] => cpus.map((c) => ({ ...c, tlb: c.tlb.map((e) => ({ ...e })) }));

const list = (xs: number[]): string =>
  xs.length === 1 ? `CPU ${xs[0]}` : `CPUs ${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** Every entry of P's PCID still holds X's old translation: usable only where P is loaded and not lazy. */
export function staleUsable(f: Frame): number[] {
  if (f.ptePresent) return [];
  return f.cpus.flatMap((c, i) => (c.loaded === "P" && c.tlb.some((e) => e.mm === "P" && e.page === "X") ? [i] : []));
}

export function build(remotes: Remote[]): Frame[] {
  const frames: Frame[] = [];
  let cpus: Cpu[] = [
    { loaded: "P", tlb: startTlb("init"), gen: 1, status: "initiator" },
    ...remotes.map((r) => ({ loaded: r, tlb: startTlb(r), gen: 1, status: START_STATUS[r] })),
  ];
  let f: Frame = {
    text: "CPU 0 runs a thread of process P and calls munmap on page X. Every CPU caches X's translation, tagged with P's PCID, at P's TLB generation 1.",
    cpus,
    ptePresent: true,
    frame: "mapped",
    tlbGen: 1,
    ipis: 0,
    deferred: 0,
  };
  frames.push(f);
  const next = (patch: Partial<Frame>) => {
    f = { ...f, cpus: clone(f.cpus), ...patch };
    frames.push(f);
    return f;
  };

  // 1. Clear the PTE and raise the generation.
  next({
    ptePresent: false,
    frame: "held",
    tlbGen: 2,
    text: "CPU 0 clears X's page-table entry and raises P's TLB generation to 2. Every cached copy of X is now stale, and X's frame cannot be reused while any CPU running P could still use one.",
  });

  // 2. Local invalidation.
  cpus = clone(f.cpus);
  cpus[0].tlb = cpus[0].tlb.filter((e) => !(e.mm === "P" && e.page === "X"));
  cpus[0].gen = 2;
  next({ cpus, text: "CPU 0 runs invlpg X on its own TLB. Without AMD's INVLPGB, no x86 instruction lets it invalidate another CPU's TLB." });

  // 3. Choose the targets.
  const targets: number[] = [];
  const lazy: number[] = [];
  const other: number[] = [];
  cpus = clone(f.cpus);
  remotes.forEach((r, i) => {
    const c = i + 1;
    if (r === "P") {
      targets.push(c);
      cpus[c].status = "ipi";
    } else if (r === "lazy") {
      lazy.push(c);
      cpus[c].status = "skip-lazy";
    } else {
      other.push(c);
      cpus[c].status = "skip-other";
    }
  });
  const parts: string[] = [];
  if (targets.length) parts.push(`${list(targets)} ${targets.length === 1 ? "runs P and gets an IPI" : "run P and each get an IPI"}`);
  if (lazy.length) parts.push(`${list(lazy)} ${lazy.length === 1 ? "is" : "are"} idle in lazy TLB mode and skipped`);
  if (other.length) parts.push(`${list(other)} ${other.length === 1 ? "has" : "have"} Q loaded and ${other.length === 1 ? "is" : "are"} skipped`);
  const joined = parts.length > 1 ? `${parts.slice(0, -1).join("; ")}; ${parts[parts.length - 1]}` : parts[0];
  next({
    cpus,
    ipis: targets.length,
    deferred: lazy.length + other.length,
    text: `CPU 0 checks each other CPU that has run P: ${joined}.${lazy.length + other.length ? " A skipped CPU cannot use its stale entry until it loads P again." : ""}`,
  });

  // 4. Remote invalidation and acknowledgement.
  cpus = clone(f.cpus);
  if (targets.length) {
    for (const c of targets) {
      cpus[c].tlb = cpus[c].tlb.filter((e) => !(e.mm === "P" && e.page === "X"));
      cpus[c].gen = 2;
      cpus[c].status = "acked";
    }
    cpus[0].status = "waiting";
    const n = targets.length;
    next({
      cpus,
      text: `${list(targets)} take${n === 1 ? "s" : ""} the interrupt, run${n === 1 ? "s" : ""} invlpg X and acknowledge${n === 1 ? "s" : ""}. CPU 0 spins until ${n === 1 ? "the acknowledgement arrives" : `all ${n} acknowledgements arrive`}.`,
    });
  } else {
    next({ cpus, text: "No other CPU runs P, so CPU 0 sends no interrupt and does not wait." });
  }

  // 5. munmap returns.
  cpus = clone(f.cpus);
  cpus[0].status = "returned";
  next({
    cpus,
    frame: "free",
    text: "munmap returns. No CPU that runs P holds the old translation, so X's frame goes back to the allocator.",
  });

  // 6. Deferred CPUs load P again and flush P's PCID.
  const deferred = [...lazy, ...other].sort((a, b) => a - b);
  deferred.forEach((c, k) => {
    cpus = clone(f.cpus);
    const wasLazy = cpus[c].loaded === "lazy";
    const had = cpus[c].tlb.filter((e) => e.mm === "P").map((e) => e.page);
    cpus[c].tlb = cpus[c].tlb.filter((e) => e.mm !== "P");
    cpus[c].gen = 2;
    cpus[c].loaded = "P";
    cpus[c].status = "flushed";
    const what = had.length > 1 ? `all ${had.length} of P's entries, the valid A among them,` : "P's entries";
    const how = wasLazy ? "leaves idle and resumes a thread of P" : "switches from Q back to P";
    const last = k === deferred.length - 1 ? " Every TLB now agrees with P's page table." : "";
    next({
      cpus,
      text: `Later, CPU ${c} ${how}. Its generation for P is 1 and P's is 2, so it flushes ${what} before P runs.${last}`,
    });
  });
  return frames;
}
