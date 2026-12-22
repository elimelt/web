// A byte-level model of a vulnerable x86-64 stack frame and the checks a return
// makes under four mitigations. The frame layout and the outcomes are recorded
// from a gcc-compiled program (memory-safety-mitigations-experiments/
// stack-smash-frame/vuln.c, four builds over -fstack-protector-strong and
// -z execstack); the figure's test checks this model against those recordings.
//
//   read(0, buf, 4096) with char buf[16]
//
// From the buffer's low address upward: buffer, 8 bytes of alignment padding,
// the stack canary, the saved frame pointer, the return address, then the
// caller's frame. The overflow writes contiguously from the buffer upward, so
// reaching the return address overwrites the canary on the way.

export interface Frame {
  buffer: number;
  pad: number;
  canary: number;
  savedRbp: number;
  ret: number;
}

export const FRAME: Frame = { buffer: 16, pad: 8, canary: 8, savedRbp: 8, ret: 8 };

export const BUFFER_END = FRAME.buffer; // 16
export const CANARY_START = FRAME.buffer + FRAME.pad; // 24
export const CANARY_END = CANARY_START + FRAME.canary; // 32
export const RBP_START = CANARY_END; // 32
export const RET_START = RBP_START + FRAME.savedRbp; // 40
export const RET_END = RET_START + FRAME.ret; // 48
/** Bytes of frame drawn, including one row of the caller's frame. */
export const FRAME_BYTES = RET_END + 8;

export interface Mitigations {
  canary: boolean;
  nx: boolean;
  shadowStack: boolean;
  aslr: boolean;
}

export const DEFAULT_MIT: Mitigations = { canary: true, nx: true, shadowStack: false, aslr: false };

/** Where the 8 bytes written over the return address point. */
export type Target = "none" | "junk" | "win" | "stack";

export interface Payload {
  /** Bytes the reader typed, placed from the buffer's low address upward. */
  fill: number[];
  /** What to write over the return address, reached by padding through the frame. */
  target: Target;
}

/** exit(7) shellcode, recorded in the fixture; its presence on the stack is what NX blocks. */
export const SHELLCODE = [0xbf, 0x07, 0x00, 0x00, 0x00, 0xb8, 0x3c, 0x00, 0x00, 0x00, 0x0f, 0x05];

/** The full byte string written into memory, from offset 0 upward. */
export function bytesOf(p: Payload): number[] {
  const fill = p.fill.slice(0, p.target === "none" ? FRAME_BYTES : RET_START);
  if (p.target === "none") return fill;
  const out = fill.slice();
  while (out.length < RET_START) out.push(0x90); // NOP padding up to the return slot
  // A symbolic 8-byte address; the exact bytes only have to look like an address.
  for (let i = 0; i < 8; i++) out.push(p.target === "junk" ? 0x41 : 0xef);
  return out;
}

export type Outcome = "returned" | "canary_abort" | "shadow_abort" | "crash_segv" | "ran_payload_code";

export interface Verdict {
  outcome: Outcome;
  /** The byte offset the write reaches (exclusive). */
  reach: number;
  why: string;
}

export function evaluate(p: Payload, m: Mitigations): Verdict {
  const bytes = bytesOf(p);
  const reach = bytes.length;
  const wroteCanary = reach > CANARY_START; // wrote at least one byte at offset >= 24
  const wroteReturn = reach > RET_START; // overwrote part of the return address

  // The epilogue checks the canary before returning. A contiguous overflow that
  // reaches it cannot reproduce the secret (its low byte is zero and the rest is
  // random), so the check fails.
  if (m.canary && wroteCanary) {
    return { outcome: "canary_abort", reach, why: "The overflow overwrote the canary; the epilogue's check fails and the process aborts before ret." };
  }
  if (!wroteReturn) {
    return { outcome: "returned", reach, why: reach > RET_START - 8 ? "The saved frame pointer is corrupted but the return address is intact, so the function returns." : "The write stays below the return address, so the function returns normally." };
  }
  // The return address was overwritten.
  if (m.shadowStack) {
    return { outcome: "shadow_abort", reach, why: "The shadow stack holds the real return address; ret finds the two copies differ and faults." };
  }
  if (reach < RET_END) {
    return { outcome: "crash_segv", reach, why: "The return address is overwritten only in part, so ret jumps to an unmapped address and the process faults." };
  }
  if (p.target === "win") {
    // Existing executable code (non-PIE, fixed address). NX does not apply; ASLR
    // does not move a non-PIE executable.
    return { outcome: "ran_payload_code", reach, why: "ret transfers control to existing executable code (return-to-libc style). NX does not stop it, and a non-PIE executable keeps its address under ASLR." };
  }
  if (p.target === "stack") {
    if (m.aslr) {
      return { outcome: "crash_segv", reach, why: "The return address points at the stack, but ASLR moved the stack, so the guessed address is wrong and ret faults." };
    }
    if (m.nx) {
      return { outcome: "crash_segv", reach, why: "The return address points at the shellcode on the stack, but the stack is non-executable, so the instruction fetch faults." };
    }
    return { outcome: "ran_payload_code", reach, why: "ret jumps to the shellcode in the buffer, which the executable stack runs." };
  }
  return { outcome: "crash_segv", reach, why: "The return address holds bytes that are not a valid code address, so ret faults." };
}

// ---- Presets, matching the recorded payloads.

function rep(byte: number, n: number): number[] {
  return new Array(n).fill(byte);
}

export const PRESETS: { id: string; label: string; payload: Payload }[] = [
  { id: "short", label: "A few bytes", payload: { fill: rep(0x41, 8), target: "none" } },
  { id: "fill", label: "Fill the buffer", payload: { fill: rep(0x41, CANARY_START), target: "none" } },
  { id: "junk", label: "Smash the return", payload: { fill: rep(0x41, RET_START), target: "junk" } },
  { id: "win", label: "Return to existing code", payload: { fill: rep(0x90, RET_START), target: "win" } },
  { id: "shell", label: "Shellcode on the stack", payload: { fill: SHELLCODE.slice(), target: "stack" } },
];

/** Parses the reader's text into bytes, as ASCII or as whitespace-separated hex. */
export function parse(text: string, mode: "text" | "hex"): number[] {
  if (mode === "text") return [...text].map((c) => c.charCodeAt(0) & 0xff);
  const out: number[] = [];
  for (const tok of text.split(/[^0-9a-fA-F]+/)) {
    for (let i = 0; i + 2 <= tok.length; i += 2) out.push(parseInt(tok.slice(i, i + 2), 16));
    if (tok.length % 2 === 1) out.push(parseInt(tok[tok.length - 1], 16));
  }
  return out;
}

/** Which frame region a byte offset falls in. */
export type Region = "buffer" | "pad" | "canary" | "rbp" | "ret" | "caller";
export function regionAt(offset: number): Region {
  if (offset < BUFFER_END) return "buffer";
  if (offset < CANARY_START) return "pad";
  if (offset < CANARY_END) return "canary";
  if (offset < RET_START) return "rbp";
  if (offset < RET_END) return "ret";
  return "caller";
}
