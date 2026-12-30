// One cpuid of a guest inside a guest: every exit the outermost KVM took for
// it, in order. model.test.ts checks this against nested-trace.txt.

export interface Exit {
  /** Reason in the trace. */
  reason: string;
  text: string;
  /** Lane that left, and lane that runs next. */
  from: 0 | 1;
  then: 0 | 1;
  why: string;
}

export const EXITS: Exit[] = [
  { reason: "cpuid", text: "cpuid", from: 0, then: 1, why: "not for it, so it wakes the inner KVM" },
  { reason: "vmsave", text: "vmsave", from: 1, then: 1, why: "store the rest of the guest’s registers" },
  { reason: "vmload", text: "vmload", from: 1, then: 1, why: "load the inner host’s own" },
  { reason: "stgi", text: "stgi", from: 1, then: 1, why: "let interrupts in again" },
  { reason: "msr", text: "rdmsr", from: 1, then: 1, why: "read a debug setting" },
  { reason: "clgi", text: "clgi", from: 1, then: 1, why: "hold interrupts back" },
  { reason: "vmload", text: "vmload", from: 1, then: 1, why: "load the guest’s registers" },
  { reason: "vmrun", text: "vmrun", from: 1, then: 0, why: "run the guest, which the outer KVM does" },
];
