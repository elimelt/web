// Xen's rules for page tables (Barham et al. 2003, 3.3.3), on a
// machine with one level of tables and two words to a frame.
// The figure and its tests run this file.

export type Use = "table" | "writable";
export type Check = "owner" | "scan" | Use;
export type Checks = Record<Check, boolean>;
export type Word = { frame: number; write: boolean } | null;
export interface Frame {
  owner: "you" | "neighbour";
  words: Word[];
  // How many uses the frame has, by kind.
  table: number;
  writable: number;
}
export class Refused extends Error {
  check: Check;
  constructor(check: Check) {
    super(check);
    this.check = check;
  }
}
// The caller works on a copy, so this undoes the whole request.
const refuse = (check: Check) => {
  throw new Refused(check);
};

// `on` holds the four switches.

function take(f: Frame, use: Use, on: Checks) {
  const other = use === "table" ? "writable" : "table";
  if (on[use] && f[other] > 0) refuse(use);
  f[use]++;
}

// Checks one word of a page table.
function admit(all: Frame[], w: Word, on: Checks) {
  if (!w) return;
  const f = all[w.frame];
  if (on.owner && f.owner !== "you") refuse("owner");
  if (w.write) take(f, "writable", on);
}

// Makes a frame a page table and checks every word in it.
export function register(
  all: Frame[], n: number, on: Checks,
) {
  take(all[n], "table", on);
  if (!on.scan) return;
  for (const w of all[n].words) admit(all, w, on);
}

// Changes one entry of a page table and checks only that one.
export function update(
  all: Frame[], n: number, i: number, w: Word, on: Checks,
) {
  admit(all, w, on);
  drop(all, all[n].words[i]);
  all[n].words[i] = w;
}

function drop(all: Frame[], w: Word) {
  if (!w?.write) return;
  // Only without the scan can an entry be there uncounted.
  const f = all[w.frame];
  f.writable = Math.max(0, f.writable - 1);
}

export function unregister(all: Frame[], n: number) {
  all[n].table--;
  for (const w of all[n].words) drop(all, w);
}
