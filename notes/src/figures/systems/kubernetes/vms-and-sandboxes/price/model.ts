// Ten operations of bench.c, each timed in a pod under runc and under gVisor
// (data.json, written by gen_data.py), on one log scale of "times as long".

import data from "./data.json" with { type: "json" };

export interface Op {
  id: keyof typeof data;
  what: string;
  /** What the program stops for: system calls, and page faults where there are any. */
  calls: number;
  faults?: number;
}

export const OPS: Op[] = [
  { id: "clock_gettime", what: "Read the clock", calls: 0 },
  { id: "getpid", what: "Ask for its own process ID", calls: 1 },
  { id: "read_dev_zero_64B", what: "Read 64 bytes from /dev/zero", calls: 1 },
  { id: "open_read_close_image", what: "Open, read, close a 1 KiB file", calls: 3 },
  { id: "creat_close_unlink_volume", what: "Create and delete a file on a volume", calls: 3 },
  { id: "mmap_touch_munmap", what: "Map, write, unmap one page", calls: 2, faults: 1 },
  { id: "tcp_rtt_1B", what: "Send a byte over loopback and get one back", calls: 4 },
  { id: "tcp_connect_accept", what: "Open and close a loopback connection", calls: 6 },
  { id: "write4k_fsync_volume", what: "Write 4 KiB on a volume, then fsync", calls: 2 },
  { id: "write4k_fsync_rootfs", what: "The same in the image’s own file system", calls: 2 },
];

export const time = (id: Op["id"]) => data[id];
export const ratio = (id: Op["id"]): number => data[id].gvisor / data[id].runc;

/** The scale: a twentieth to 200 times as long. */
export const LOW = Math.log10(0.05);
export const HIGH = Math.log10(200);
export const TICKS = [0.1, 1, 10, 100];
/** Where a ratio stands on the scale, 0 to 1. */
export const place = (x: number): number => Math.min(1, Math.max(0, (Math.log10(x) - LOW) / (HIGH - LOW)));

const two = (x: number): string => (x < 9.95 ? x.toFixed(1).replace(/\.0$/, "") : String(Math.round(x)));
export const duration = (ns: number): string => (ns < 999.5 ? `${Math.round(ns)}\u00a0ns` : `${two(ns / 1000)}\u00a0µs`);
/** A ratio in words: "47 times as long", "12 times faster". */
export function inWords(x: number): string {
  if (x > 0.96 && x < 1.05) return "just as long";
  return x < 1 ? `${two(1 / x)} times faster` : `${two(x)} times as long`;
}
/** The time gVisor adds, and what the program stopped for. */
export function added(op: Op): string {
  const { runc, gvisor } = data[op.id];
  const extra = gvisor - runc;
  const stops = [op.calls === 0 ? "no call" : `${op.calls} call${op.calls > 1 ? "s" : ""}`, ...(op.faults ? [`${op.faults} page fault`] : [])].join(", ");
  return `${stops}, ${duration(Math.abs(extra))}\u00a0${extra < 0 ? "less" : "more"}`;
}
