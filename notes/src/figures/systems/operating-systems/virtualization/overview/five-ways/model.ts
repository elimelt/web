// One critical section run five ways, with an interrupt arriving before one of
// its steps. Who learns that the guest turned interrupts off, who learns that it
// turned them on again, and so when the guest hears the interrupt. The test
// compares every case with a recording (overview-experiments/ways.jsonl).

export type Way = "bare" | "trap" | "translated" | "xen" | "hardware";
export type Restore = "popf" | "sti";
/** Before step 0 to 5, 6 for the work after them, or never. */
export type Arrival = number | null;

export const WAYS: Way[] = ["bare", "trap", "translated", "xen", "hardware"];
export const STEPS: Record<Restore, string[]> = {
  popf: ["pushf", "pop rax", "cli", "mov [shared], rbx", "push rax", "popf"],
  sti: ["pushf", "pop rax", "cli", "mov [shared], rbx", "test ah, 2", "sti"],
};
export const CLI = 2;
export const RESTORE = 5;
export const AFTER = 6;

export type Entry = "interrupt" | "cli" | "sti" | "hypercall" | "window";
export interface Run {
  /** The step before which the guest's handler runs, or null if it never does. */
  heard: number | null;
  /** Each time the hypervisor is entered, and at which step. */
  entries: { at: number; why: Entry }[];
  /** Whoever keeps the flag still has it off after the section. */
  stuck: boolean;
}

export function run(way: Way, restore: Restore, arrives: Arrival): Run {
  // popf in user mode changes nothing and stops nowhere.
  const stuck = way === "trap" && restore === "popf";
  const held = arrives !== null && arrives > CLI;
  const waits = held && arrives <= RESTORE;
  const heard = arrives === null || (stuck && held) ? null : waits ? AFTER : arrives;

  const entries: Run["entries"] = [];
  if (way === "trap") {
    entries.push({ at: CLI, why: "cli" });
    if (restore === "sti") entries.push({ at: RESTORE, why: "sti" });
  }
  // The device's interrupt goes to whoever runs the machine.
  if (way !== "bare" && arrives !== null) entries.push({ at: arrives, why: "interrupt" });
  if (way === "xen" && waits) entries.push({ at: RESTORE, why: "hypercall" });
  if (way === "hardware" && waits) entries.push({ at: RESTORE, why: "window" });
  return { heard, entries, stuck };
}
