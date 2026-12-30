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

/** ok: in bounds. quiet: out of bounds, nothing noticed. wrong: a wrong role was used. */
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
  if (k === "wrong") return at > 19 ? "The wrong role was used, and the run ended normally. Nothing used the bytes past role again." : "The wrong role was used, and the run ended normally.";
  if (k === "wrong-canary") return "The wrong role was used first. The canary is compared only when handle returns.";
  if (k === "wrong-crash") return `The wrong role was used first. Then handle returned to an address ${at < 47 ? `with ${at - 39} of its 8 bytes overwritten` : "made of As"}.`;
  if (k === "canary") return `The canary changed, and handle found out when it returned.${but}`;
  if (k === "crash") return at > 47 ? "The return address of main changed, and main crashed when it returned." : `One byte of the return address changed. Nothing checked it: the crash is only where that address happened to lead.${but}`;
  if (build === "asan") return at > 63 ? "This byte lies past the poisoned bytes around u, so the write looked fine." : "Out of bounds, and not noticed.";
  if (at < 24) return "Nobody uses this byte, and nobody noticed.";
  if (at < 32) return "Without a canary these bytes are unused. Nobody noticed.";
  if (at < 40) return "The write jumped over the canary’s place into a register that handle saved for main. Main never reads it again, and nobody noticed.";
  return "The write landed in main’s frame, beyond handle’s own, and nobody noticed.";
}
