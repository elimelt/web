// A small register-and-memory emulator of the RtlZeroMemory failure, free of
// the DOM. It runs the zeroing loop over a 64-byte buffer, takes an interrupt
// before a chosen store, runs the interrupt entry, the handler and the return,
// and finishes the loop. Three switches select the three changes the note
// describes:
//
//   fpu:    RtlZeroMemory and RtlCopyMemory move data through the 8-byte
//           floating point register F0 instead of the 4-byte EAX;
//   noSave: the interrupt entry saves only the integer registers;
//   copy:   the interrupt handler calls RtlCopyMemory.
//
// The instruction set is simplified (one load or store per instruction), and
// the handler's 32-byte source buffer is sample data for the emulation.

export interface Switches {
  fpu: boolean;
  noSave: boolean;
  copy: boolean;
}

export const BUF = 64;
export const SRC_TEXT = "network packet payload, 32 bytes";
export const SRC = Array.from(SRC_TEXT, (c) => c.charCodeAt(0));
/** What the buffer held before RtlZeroMemory ran. */
export const STALE = 0xee;

export type Phase = "zero" | "entry" | "handler" | "exit" | "resume";

export interface Exec {
  phase: Phase;
  text: string;
  /** F0 after the instruction, 8 bytes. */
  f0: number[];
  /** EAX after the instruction, 4 bytes. */
  eax: number[];
  /** Buffer offset written by this instruction, if any. */
  wrote?: number;
}

export interface Result {
  width: number;
  stores: number;
  /** Interrupt taken before zero-loop instruction p (0 = the register load, 1..stores = stores, stores + 1 = after the loop), or null. */
  p: number | null;
  buf: number[];
  trace: Exec[];
  corrupt: number[];
}

export const storeWidth = (s: Switches) => (s.fpu ? 8 : 4);
export const storeCount = (s: Switches) => BUF / storeWidth(s);

/** Runs the scenario. */
export function run(sw: Switches, p: number | null): Result {
  const width = storeWidth(sw);
  const stores = storeCount(sw);
  const mem = new Array<number>(BUF).fill(STALE);
  const dst2 = new Array<number>(SRC.length).fill(0);
  let f0 = new Array<number>(8).fill(0x7f); // whatever F0 held before
  let eax = [0x11, 0x22, 0x33, 0x44];
  const trace: Exec[] = [];
  const log = (phase: Phase, text: string, wrote?: number) => trace.push({ phase, text, f0: [...f0], eax: [...eax], wrote });
  const reg = sw.fpu ? "f0" : "eax";

  // The zeroing loop, as a list of instructions run by index.
  const zeroStep = (i: number, phase: Phase) => {
    if (i === 0) {
      if (sw.fpu) f0 = new Array(8).fill(0);
      else eax = [0, 0, 0, 0];
      log(phase, sw.fpu ? "mov f0, 0" : "xor eax, eax");
      return;
    }
    const at = (i - 1) * width;
    const val = sw.fpu ? f0 : eax;
    for (let b = 0; b < width; b++) mem[at + b] = val[b];
    log(phase, `mov [edi+${at}], ${reg}`, at);
  };

  const interrupt = () => {
    const savedInt = [...eax];
    const savedF0 = [...f0];
    log("entry", sw.noSave ? "push eax, ecx, esi, edi" : "push eax, ecx, esi, edi; fsave");
    if (sw.copy) {
      // RtlCopyMemory(dst2, SRC, 32) through the same register choice.
      for (let at = 0; at < SRC.length; at += width) {
        if (sw.fpu) f0 = SRC.slice(at, at + 8);
        else eax = SRC.slice(at, at + 4);
        log("handler", `mov ${reg}, [esi+${at}]`);
        const val = sw.fpu ? f0 : eax;
        for (let b = 0; b < width; b++) dst2[at + b] = val[b];
        log("handler", `mov [edi+${at}], ${reg}`);
      }
    } else log("handler", "(no memory copy)");
    eax = savedInt;
    if (!sw.noSave) f0 = savedF0;
    log("exit", sw.noSave ? "pop edi, esi, ecx, eax; iret" : "frstor; pop edi, esi, ecx, eax; iret");
  };

  for (let i = 0; i <= stores; i++) {
    if (p === i) interrupt();
    zeroStep(i, p !== null && i >= p ? "resume" : "zero");
  }
  if (p === stores + 1) interrupt();

  const corrupt = mem.map((v, i) => (v !== 0 ? i : -1)).filter((i) => i >= 0);
  return { width, stores, p, buf: mem, trace, corrupt };
}

/** Converts an interrupt byte offset (0..64, a store boundary) to a position p. */
export const positionOf = (sw: Switches, offset: number | null): number | null =>
  offset === null ? null : Math.floor(offset / storeWidth(sw)) + 1;

export const hex = (bytes: number[]) => bytes.map((b) => b.toString(16).padStart(2, "0")).join(" ");
export const ascii = (bytes: number[]) => bytes.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : "·")).join("");
