// Places left for each region once one address is known, from 40,000 recorded
// runs (leaks.json, made by leaks.py). Highest addresses first.

import data from "./leaks.json" with { type: "json" };

export type Layout = "pie" | "nopie";
export const REGIONS = [
  { id: "argv", name: "argv", group: "stack" },
  { id: "stack", name: "local variable", group: "stack" },
  { id: "vdso", name: "vDSO", group: "mmap area" },
  { id: "mmap", name: "small mmap", group: "mmap area" },
  { id: "libc", name: "libc", group: "mmap area" },
  { id: "malloc", name: "64 MiB malloc", group: "mmap area" },
  { id: "heap", name: "heap", group: "program" },
  { id: "program", name: "code", group: "program" },
] as const;
export type Region = (typeof REGIONS)[number]["id"];
export const MOST = 30;

const at = (r: Region): number => data.names.indexOf(r);
/** Bits of the address nobody knows, before any leak. */
export const alone = (layout: Layout, r: Region): number => data[layout].alone[at(r)];
/** The same once the address of `leaked` is known. */
export const left = (layout: Layout, leaked: Region | "", r: Region): number => (leaked ? data[layout].left[at(leaked)][at(r)] : alone(layout, r));

export function places(bits: number): string {
  const n = 2 ** bits;
  if (n < 1000) return String(Math.round(n));
  if (n < 1e6) return `${Math.round(n / 1000)} thousand`;
  if (n < 1e9) return `${Math.round(n / 1e6)} million`;
  return `${Math.round(n / 1e9)} billion`;
}
