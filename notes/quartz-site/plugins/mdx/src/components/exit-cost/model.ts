// The exit-cost figure's model: the recorded timings grouped into the rows the
// chart draws, their medians, the log-scale axis, and what a given VM exit
// rate costs a vCPU when every exit costs the measured median of cpuid leaf 0.
// No DOM access, so the build, the browser and the tests all run it.

import { EXITBENCH, PINGPONG } from "./data";

export type Group = "guest" | "exit";

export interface Row {
  key: string;
  label: string;
  group: Group;
  /** One sentence on why the operation does or does not leave the guest. */
  note: string;
  /** "op" for exitbench (ns per operation), "round trip" for pingpong. */
  unit: "op" | "round trip";
  runs: number[];
  median: number;
  min: number;
  max: number;
}

export const GROUPS: { group: Group; title: string }[] = [
  { group: "guest", title: "Stays in the guest" },
  { group: "exit", title: "Exits to the hypervisor" },
];

interface Spec {
  key: string;
  source: "exitbench" | "pingpong";
  label: string;
  group: Group;
  note: string;
}

const SPECS: Spec[] = [
  { key: "rdtsc", source: "exitbench", label: "rdtsc", group: "guest", note: "Reads the timestamp counter; KVM does not intercept it." },
  { key: "rdtscp", source: "exitbench", label: "rdtscp", group: "guest", note: "Reads the timestamp counter and processor id; not intercepted." },
  { key: "getpid", source: "exitbench", label: "getpid syscall", group: "guest", note: "A system call enters the guest kernel and returns without the hypervisor." },
  { key: "spin_0_1", source: "pingpong", label: "spin round trip, 2 vCPUs", group: "guest", note: "Two threads on two vCPUs busy-wait on shared memory; no exit." },
  { key: "int3_sigtrap", source: "exitbench", label: "int3 → SIGTRAP", group: "guest", note: "KVM does not intercept #BP, so the guest kernel delivers the signal itself." },
  { key: "block_0_0", source: "pingpong", label: "futex round trip, same vCPU", group: "guest", note: "Futex wait and wake on one vCPU: a guest context switch, no IPI." },
  { key: "cpuid_0", source: "exitbench", label: "cpuid leaf 0", group: "exit", note: "cpuid always exits to the hypervisor under VMX." },
  { key: "cpuid_1", source: "exitbench", label: "cpuid leaf 1", group: "exit", note: "cpuid always exits to the hypervisor under VMX." },
  { key: "cpuid_b", source: "exitbench", label: "cpuid leaf 0xb", group: "exit", note: "cpuid always exits to the hypervisor under VMX." },
  { key: "cpuid_40000000", source: "exitbench", label: "cpuid leaf 0x40000000", group: "exit", note: "The KVM signature leaf; an exit like every cpuid." },
  { key: "vmcall", source: "exitbench", label: "vmcall from user mode", group: "exit", note: "A hypercall exits; KVM returns -KVM_EPERM to user mode without a signal." },
  { key: "ud2_sigill", source: "exitbench", label: "ud2 → SIGILL (#UD intercepted)", group: "exit", note: "KVM intercepts #UD, so this is an exit plus the guest kernel's signal path." },
  { key: "vmcall_plus_ud2", source: "exitbench", label: "vmcall, then ud2 → SIGILL", group: "exit", note: "Both back to back: two exits and one signal." },
  { key: "block_0_1", source: "pingpong", label: "futex round trip, 2 vCPUs", group: "exit", note: "The waker sends an IPI and the idle vCPU halts, so both sides exit." },
];

/** The median of a list: the middle value, or the mean of the two middle values. */
export function median(values: number[]): number {
  if (!values.length) throw new Error("median of an empty list");
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export const ROWS: Row[] = SPECS.map((spec) => {
  const runs = (spec.source === "exitbench" ? EXITBENCH : PINGPONG)[spec.key];
  if (!runs) throw new Error(`no data for ${spec.key}`);
  return {
    key: spec.key,
    label: spec.label,
    group: spec.group,
    note: spec.note,
    unit: spec.source === "exitbench" ? "op" : "round trip",
    runs,
    median: median(runs),
    min: Math.min(...runs),
    max: Math.max(...runs),
  };
});

export const rowByKey = (key: string): Row => {
  const row = ROWS.find((r) => r.key === key);
  if (!row) throw new Error(`no row ${key}`);
  return row;
};

/** The cost charged per exit in the CPU-share calculation: the median cpuid leaf 0, in ns. */
export const EXIT_COST_NS = rowByKey("cpuid_0").median;

// The time axis, log scale.
export const AXIS_MIN_NS = 10;
export const AXIS_MAX_NS = 30_000;
export const AXIS_DECADES = [10, 100, 1_000, 10_000];

/** Position of a time on the axis, 0 at AXIS_MIN_NS and 1 at AXIS_MAX_NS, clamped. */
export function axisFraction(ns: number): number {
  const f = (Math.log10(ns) - Math.log10(AXIS_MIN_NS)) / (Math.log10(AXIS_MAX_NS) - Math.log10(AXIS_MIN_NS));
  return Math.min(1, Math.max(0, f));
}

// The exit-rate slider. Its position is log10 of the rate; the rate it shows
// is rounded to two significant figures so the text reads 10,000, not 10,023.
export const RATE_MIN = 100;
export const RATE_MAX = 1_000_000;
export const SLIDER_MIN = Math.log10(RATE_MIN);
export const SLIDER_MAX = Math.log10(RATE_MAX);
export const SLIDER_STEP = 0.01;

/** x rounded to `digits` significant figures. */
export const roundSig = (x: number, digits: number): number => {
  const p = 10 ** (Math.floor(Math.log10(x)) - digits + 1);
  return Math.round(x / p) * p;
};
const round2 = (x: number): number => roundSig(x, 2);

export function rateFromSlider(position: number): number {
  const p = Math.min(SLIDER_MAX, Math.max(SLIDER_MIN, position));
  return Math.min(RATE_MAX, Math.max(RATE_MIN, round2(10 ** p)));
}

/** The slider position for a rate, on the slider's step grid. */
export function sliderFromRate(rate: number): number {
  return Math.round(Math.log10(rate) / SLIDER_STEP) * SLIDER_STEP;
}

export const PRESETS = {
  default: { rate: 10_000 },
  heavy: { rate: 50_000 },
} as const;
export type PresetKey = keyof typeof PRESETS;

export const presetKey = (value: unknown): PresetKey =>
  typeof value === "string" && Object.prototype.hasOwnProperty.call(PRESETS, value) ? (value as PresetKey) : "default";

export interface Cost {
  rate: number;
  costNs: number;
  /** rate x cost as a fraction of one vCPU, uncapped. */
  demand: number;
  /** demand capped at 1: the share of the vCPU spent in exits. */
  share: number;
  /** The rate at which exits alone would fill the vCPU. */
  saturationRate: number;
}

/** What `rate` exits per second cost one vCPU at `costNs` per exit. */
export function exitCost(rate: number, costNs: number = EXIT_COST_NS): Cost {
  const demand = (rate * costNs) / 1e9;
  return { rate, costNs, demand, share: Math.min(1, demand), saturationRate: 1e9 / costNs };
}

// Formatting, shared by render and client.

/** A duration with three significant figures: "14.8 ns", "192 ns", "5.66 µs". */
export function formatNs(ns: number): string {
  if (ns < 999.5) return `${Number(ns.toPrecision(3))} ns`;
  return `${(ns / 1000).toPrecision(3)} µs`;
}

export const formatRate = (rate: number): string => Math.round(rate).toLocaleString("en-US");

/** A fraction as a percent: two significant figures below 10%, whole percents above. */
export function formatPercent(fraction: number): string {
  const p = fraction * 100;
  if (p >= 9.95) return `${Math.round(p).toLocaleString("en-US")}%`;
  return `${Number(p.toPrecision(2))}%`;
}

/** The sentence under the slider. */
export function costWords(cost: Cost): string {
  const head = `${formatRate(cost.rate)} exits/s at ${formatNs(cost.costNs)} each`;
  if (cost.demand <= 1) {
    return `${head} = ${formatPercent(cost.share)} of the vCPU, leaving ${formatPercent(1 - cost.share)} for the guest.`;
  }
  return `${head} would need ${formatPercent(cost.demand)} of the vCPU. It saturates at about ${formatRate(roundSig(cost.saturationRate, 3))} exits/s, with no time left for the guest.`;
}
