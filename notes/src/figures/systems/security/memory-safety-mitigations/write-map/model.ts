// What each build did with one write, from the recorded runs (map.json, made
// by map.py), and in words. predict() says the same from the rule each build
// follows; the test compares the two.

import data from "./map.json" with { type: "json" };

export type Mode = "copy" | "index";
export const LAST = 72;
export const BUILDS = [
  { id: "none", name: "No protection" },
  { id: "canary", name: "Stack canary" },
  { id: "fortify", name: "FORTIFY" },
  { id: "distro", name: "Ubuntu’s default" },
  { id: "ubsan", name: "UBSan" },
  { id: "asan", name: "AddressSanitizer" },
  { id: "rust", name: "Rust" },
] as const;
export type Build = (typeof BUILDS)[number]["id"];

/** handle's frame in the first five builds, read from their machine code. */
export const FRAME = [
  { from: 0, to: 15, name: "name" },
  { from: 16, to: 19, name: "role" },
  { from: 20, to: 23, name: "" },
  { from: 24, to: 31, name: "canary" },
  { from: 32, to: 39, name: "saved register" },
  { from: 40, to: 47, name: "return address" },
  { from: 48, to: LAST, name: "main’s frame" },
];

/** ok: in bounds. quiet: out of bounds, not detected. wrong: a wrong role was used. */
export type Kind = "ok" | "quiet" | "wrong" | "wrong-canary" | "wrong-crash" | "canary" | "crash" | "stopped";
const KINDS: Record<string, Kind> = { "!": "wrong", c: "wrong-canary", X: "wrong-crash", C: "canary", x: "crash", F: "stopped", S: "stopped", U: "stopped", P: "stopped" };

export const letter = (build: Build, mode: Mode, at: number): string => data.map[build][mode][at];
export const kind = (build: Build, mode: Mode, at: number): Kind => KINDS[letter(build, mode, at)] ?? (at < 16 ? "ok" : "quiet");

/** Neighbouring offsets with one outcome, as [from, to, kind]. */
export function runs(build: Build, mode: Mode): [number, number, Kind][] {
  const out: [number, number, Kind][] = [];
  for (let at = 0; at <= LAST; at++) {
    const k = kind(build, mode, at);
    const last = out.at(-1);
    if (last && last[2] === k) last[1] = at;
    else out.push([at, at, k]);
  }
  return out;
}

/** The rules, without the recording. */
export function predict(build: Build, mode: Mode, at: number): string {
  const hits = (from: number, to: number) => at >= from && (mode === "copy" || at <= to);
  if (build === "rust" && at >= 16) return "P";
  if (build === "ubsan" && mode === "index" && at >= 16) return "U";
  if ((build === "fortify" || build === "distro") && mode === "copy" && at >= 20) return "F";
  if (build === "asan" && hits(20, 63)) return "S";
  const wrong = hits(16, 19);
  if ((build === "canary" || build === "distro") && hits(24, 31)) return wrong ? "c" : "C";
  if (build !== "asan" && (hits(40, 47) || hits(72, 79))) return wrong ? "X" : "x";
  return wrong ? "!" : ".";
}

const role = (mode: Mode, at: number): number => (data.roles as Record<string, number>)[`${mode} ${at}`] ?? 0;

/** What the run printed and how it ended. */
export function said(build: Build, mode: Mode, at: number): string[] {
  const n = mode === "copy" ? at + 1 : at;
  const printed = `role=${role(mode, at)}`;
  switch (letter(build, mode, at)) {
    case "F": return ["*** buffer overflow detected ***: terminated", "SIGABRT"];
    case "S": return ["ERROR: AddressSanitizer: stack-buffer-overflow", "exit 1"];
    case "U": return [`over.c:18:15: runtime error: index ${n} out of bounds for type 'char [16]'`, "exit 1"];
    case "P": return [mode === "copy" ? `range end index ${n} out of range for slice of length 16` : `index out of bounds: the len is 16 but the index is ${n}`, "exit 101"];
    case "c": case "C": return [printed, "*** stack smashing detected ***: terminated", "SIGABRT"];
    case "x": case "X": return [printed, "SIGSEGV"];
    default: return [printed, "done", "exit 0"];
  }
}

/** The cause, in a sentence or two. */
export function why(build: Build, mode: Mode, at: number): string {
  const odd = (data.rare as [string, string, number, Record<string, number>][]).find((r) => r[0] === build && r[1] === mode && r[2] === at)?.[3]["."];
  const but = odd ? ` In ${odd} of ${data.runs} runs that byte was already an A, so nothing changed and the run ended normally.` : "";
  const k = kind(build, mode, at);
  if (k === "ok") return "In bounds.";
  if (k === "stopped") return "Stopped before anything was written out of bounds.";
  if (k === "wrong") return at > 19 ? "The wrong role was used, and the run ended normally. The bytes past role were not used again." : "The wrong role was used, and the run ended normally.";
  if (k === "wrong-canary") return "The wrong role was used first. The canary is compared only when handle returns.";
  if (k === "wrong-crash") return `The wrong role was used first. Then handle returned to an address ${at < 47 ? `with ${at - 39} of its 8 bytes overwritten` : "made of As"}.`;
  if (k === "canary") return `The canary changed, and the check at the end of handle detected it.${but}`;
  if (k === "crash") return at > 47 ? "The return address of main changed, and main crashed when it returned." : `One byte of the return address changed. No check detected it. The run crashed because handle returned to the changed address.${but}`;
  if (build === "asan") return at > 63 ? "This byte lies past the poisoned bytes around u, so the write was not detected." : "Out of bounds, and not detected.";
  if (at < 24) return "Out of bounds, and not detected. This byte is unused.";
  if (at < 32) return "Out of bounds, and not detected. Without a canary these bytes are unused.";
  if (at < 40) return "Out of bounds, and not detected. The write skipped the canary’s place and changed a register that handle saved for main, which main does not read again.";
  return "Out of bounds, and not detected. The write landed in main’s frame, beyond handle’s own.";
}
