// The I/O path explorer replays measurements; nothing in it is simulated.
//
//   read     a 1 GiB page-cached file streamed by read(2) with buffers from
//            4 KiB to 8 MiB, or by mmap(2), with a loop that sums every byte
//   socket   the same file sent to a stream socket (TCP over loopback, or
//            AF_UNIX) by read + write, mmap + write, sendfile(2) or splice(2),
//            with a receiving process on another CPU
//   format   one table (184,451 rows of file-system metadata) stored as CSV,
//            Parquet or Arrow IPC and read with pyarrow on one core
//
// Every throughput, time and counter comes from the harness's own output
// (data.ts, generated from streaming-summary.json). The stages say which
// copies each path makes; for the read and socket paths these follow from the
// system calls used (read and write copy, mmap maps, sendfile and splice pass
// page references to the socket), for the formats the byte counts are the
// kernel's rchar counter and Arrow's allocated bytes.

import { DATA } from "./data";

export { DATA };

export type Group = "read" | "socket" | "format";
export type What = "table" | "column";
export const GROUPS: Group[] = ["read", "socket", "format"];

export const KiB = 1024;
export const MiB = 1024 * KiB;
export const GiB = 1024 * MiB;
/** Per-core L2 as the guest reports it (8 MiB over 4 instances). */
export const L2 = 2 * MiB;

export interface Stage {
  /** Where the bytes go, e.g. "page cache → buffer". */
  step: string;
  /** The mechanism, e.g. "read() copies". */
  how: string;
  /** Bytes the CPU writes at this stage per GiB of file (I/O groups), or bytes read() returns and Arrow allocates per scan (formats). */
  bytes: number;
}

export interface Row {
  id: string;
  label: string;
  section?: string;
  /** The timed quantity: GB/s for I/O, milliseconds per scan for formats. */
  value: [number, number, number];
  runs: number;
  stages: Stage[];
  counters: string[];
}

export const gib = DATA.io["read-4096"].bytes;

const int = (n: number): string => Math.round(n).toLocaleString("en-US");
export const fmtBytes = (b: number): string => {
  if (b === 0) return "0";
  if (b >= GiB) return `${+(b / GiB).toFixed(2)} GiB`;
  if (b >= 1e6) return `${(b / 1e6).toFixed(1)} MB`;
  if (b >= 1e5) return `${(b / 1e6).toFixed(2)} MB`;
  if (b >= 1e3) return `${(b / 1e3).toFixed(1)} kB`;
  return `${b} B`;
};
export const sizeLabel = (b: number): string => (b >= MiB ? `${b / MiB} MiB` : `${b / KiB} KiB`);

export const READ_BUFS = [4096, 16384, 65536, 131072, 262144, 1048576, 4194304, 8388608];

function ioCounters(key: string): string[] {
  const d = DATA.io[key];
  const out = [`${int(d.syscalls)} system calls per GiB`, `${int(d.minflt)} page faults per GiB`];
  out.push(
    d.rx_cpu_s
      ? `CPU per GiB: ${d.cpu_s[0].toFixed(2)} s send, ${d.rx_cpu_s[0].toFixed(2)} s receive`
      : `CPU ${d.cpu_s[0].toFixed(2)} s per GiB`,
  );
  return out;
}

function readRows(): Row[] {
  const rows: Row[] = READ_BUFS.map((b) => {
    const key = `read-${b}`;
    const fits = b <= L2;
    return {
      id: key,
      label: `read, ${sizeLabel(b)}`,
      value: DATA.io[key].gbs,
      runs: DATA.io[key].runs,
      stages: [
        { step: "page cache → buffer", how: "read() copies", bytes: gib },
        { step: "buffer → sum loop", how: fits ? "loads; buffer fits in L2" : "loads; buffer exceeds 2 MiB L2", bytes: 0 },
      ],
      counters: ioCounters(key),
    };
  });
  rows.push({
    id: "mmap-none",
    label: "mmap",
    value: DATA.io["mmap-none"].gbs,
    runs: DATA.io["mmap-none"].runs,
    stages: [
      { step: "page cache → page table", how: "fault maps 64 KiB at a time", bytes: 0 },
      { step: "mapping → sum loop", how: "loads from the page cache", bytes: 0 },
    ],
    counters: ioCounters("mmap-none"),
  });
  rows.push({
    id: "mmap-populate",
    label: "mmap, populated",
    value: DATA.io["mmap-populate"].gbs,
    runs: DATA.io["mmap-populate"].runs,
    stages: [
      { step: "page cache → page table", how: "MAP_POPULATE maps it all first", bytes: 0 },
      { step: "mapping → sum loop", how: "loads from the page cache", bytes: 0 },
    ],
    counters: ioCounters("mmap-populate"),
  });
  return rows;
}

function socketRows(): Row[] {
  const rows: Row[] = [];
  for (const [prefix, section] of [
    ["", "TCP over loopback"],
    ["unix-", "AF_UNIX"],
  ]) {
    const recv: Stage = { step: "socket → receiver", how: "recv() copies", bytes: gib };
    const defs: [string, string, Stage[]][] = [
      ["rw", "read + write", [
        { step: "page cache → buffer", how: "read() copies", bytes: gib },
        { step: "buffer → socket", how: "write() copies", bytes: gib },
        recv,
      ]],
      ["mmapw", "mmap + write", [
        { step: "page cache → mapping", how: "page faults, no copy", bytes: 0 },
        { step: "mapping → socket", how: "write() copies", bytes: gib },
        recv,
      ]],
      ["sendfile", "sendfile", [
        { step: "page cache → socket", how: "sendfile() passes page refs", bytes: 0 },
        recv,
      ]],
      ["splice", "splice", [
        { step: "page cache → pipe", how: "splice() passes page refs", bytes: 0 },
        { step: "pipe → socket", how: "splice() passes page refs", bytes: 0 },
        recv,
      ]],
    ];
    for (const [how, label, stages] of defs) {
      const key = `send-${prefix}${how}`;
      rows.push({ id: key, label, section, value: DATA.io[key].gbs, runs: DATA.io[key].runs, stages, counters: ioCounters(key) });
    }
  }
  return rows;
}

export const FORMATS = ["csv", "parquet-snappy", "parquet-none", "feather-none", "feather-lz4"] as const;
const FORMAT_LABEL: Record<string, string> = {
  csv: "CSV",
  "parquet-snappy": "Parquet, Snappy",
  "parquet-none": "Parquet, plain",
  "feather-none": "Arrow IPC, mapped",
  "feather-lz4": "Arrow IPC, LZ4",
};

function formatStages(fmt: string, what: What): Stage[] {
  const s = DATA.formats.scans[`${fmt}/${what}`];
  const one = what === "column";
  if (fmt === "csv") {
    return [
      { step: "page cache → buffer", how: "read() copies the whole file", bytes: s.rchar },
      { step: "text → Arrow arrays", how: one ? "tokenize all, convert 1 column" : "tokenize and convert", bytes: s.pool_bytes },
    ];
  }
  if (fmt.startsWith("parquet")) {
    const codec = fmt === "parquet-snappy" ? "decompress, decode" : "decode";
    return [
      { step: "page cache → buffer", how: one ? "read() of 1 column chunk" : "read() of all column chunks", bytes: s.rchar },
      { step: "pages → Arrow arrays", how: codec, bytes: s.pool_bytes },
    ];
  }
  return [
    { step: "page cache → mapping", how: "mmap(); only the footer is read", bytes: s.rchar },
    {
      step: "mapping → Arrow arrays",
      how: fmt === "feather-lz4" ? "LZ4 decompress" : one ? "ipc.open_file + select, no copy" : "arrays point into the mapping",
      bytes: s.pool_bytes,
    },
  ];
}

function formatRows(what: What): Row[] {
  return FORMATS.map((fmt) => {
    const s = DATA.formats.scans[`${fmt}/${what}`];
    return {
      id: fmt,
      label: FORMAT_LABEL[fmt],
      value: s.ms,
      runs: s.runs,
      stages: formatStages(fmt, what),
      counters: [
        `file ${fmtBytes(DATA.formats.files[fmt])}`,
        `${int(s.syscr)} read() calls`,
        `${int(s.minflt)} page faults`,
      ],
    };
  });
}

export function rows(group: Group, what: What = "table"): Row[] {
  if (group === "read") return readRows();
  if (group === "socket") return socketRows();
  return formatRows(what);
}

/** The most stages any row of the group has, so the panel keeps one height. */
export function maxStages(group: Group): number {
  const all = group === "format" ? [...rows(group, "table"), ...rows(group, "column")] : rows(group);
  return Math.max(...all.map((r) => r.stages.length));
}

/** Bar scale: linear GB/s from 0 for I/O, log milliseconds for formats; covers both variants of a group. */
export function scale(group: Group): { lo: number; hi: number; log: boolean } {
  const all = group === "format" ? [...rows(group, "table"), ...rows(group, "column")] : rows(group);
  const hi = Math.max(...all.map((r) => r.value[2]));
  if (group !== "format") return { lo: 0, hi: Math.ceil(hi), log: false };
  const lo = Math.min(...all.map((r) => r.value[1]));
  return { lo: 10 ** Math.floor(Math.log10(lo)), hi: 10 ** Math.ceil(Math.log10(hi)), log: true };
}

/** A value's position along the bar, 0 to 1. */
export function frac(group: Group, v: number): number {
  const s = scale(group);
  const f = s.log ? (Math.log10(v) - Math.log10(s.lo)) / (Math.log10(s.hi) - Math.log10(s.lo)) : (v - s.lo) / (s.hi - s.lo);
  return Math.min(1, Math.max(0, f));
}

export function preset(props: { group?: unknown; what?: unknown; select?: unknown }): { group: Group; what: What; select: string } {
  const group = GROUPS.includes(props.group as Group) ? (props.group as Group) : "read";
  const what: What = props.what === "column" ? "column" : "table";
  const ids = rows(group, what).map((r) => r.id);
  const select = typeof props.select === "string" && ids.includes(props.select) ? props.select : ids[0];
  return { group, what, select };
}
