// Markup for the seccomp filter figure. The build runs the chosen system call
// through the real Docker filter and renders the whole figure with the
// controls disabled; the client redraws the same parts from these functions.
//
// Parts: the verdict (the action, instructions executed, and whether the
// kernel's action cache skips the filter), a strip of every instruction with
// the executed ones marked, the executed path as a listing, a map of all 470
// x86_64 syscall numbers, and the costs measured on Linux 6.18.

import { esc, num } from "../../shared/format";
import { MEASURED } from "./data";
import {
  AUDIT_ARCH_I386,
  AUDIT_ARCH_X86_64,
  NR_SYSCALLS,
  actionName,
  actionTone,
  cacheLookup,
  cacheable,
  constAllow,
  disasm,
  field,
  loadedBefore,
  overview,
  parseArg,
  program,
  run,
  syscallName,
  syscallNumber,
  type Cell,
  type Layout,
  type Run,
} from "./model";

export interface Props {
  /** linear (default) or tree */
  layout?: string;
  /** a syscall name or number; default getpid */
  syscall?: string | number;
  /** args[0] (decimal or 0x hex) for syscalls whose rules compare it */
  arg?: string | number;
  /** x86_64 (default) or i386 */
  arch?: string;
  caption?: string;
}

export interface State {
  layout: Layout;
  arch: "x86_64" | "i386";
  nr: number;
  /** The six arguments as decimal strings (JSON has no BigInt). */
  args: string[];
}

/** The quick picks; arg is the value the argument input starts at for that call. */
export const COMMON: { name: string; arg?: string }[] = [
  { name: "read" },
  { name: "write" },
  { name: "openat" },
  { name: "futex" },
  { name: "epoll_wait" },
  { name: "getpid" },
  { name: "clone", arg: "0x11" },
  { name: "personality", arg: "0xffffffff" },
  { name: "socket", arg: "2" },
  { name: "mount" },
  { name: "unshare" },
  { name: "bpf" },
  { name: "keyctl" },
  { name: "ptrace" },
  { name: "io_uring_setup" },
];

/** Named values for the argument the profile's rules test. */
export const ARG_PRESETS: Record<string, [string, string][]> = {
  personality: [["0x0", "PER_LINUX"], ["0x8", "PER_LINUX32"], ["0x20000", "UNAME26"], ["0xffffffff", "query"], ["0x40000", "ADDR_NO_RANDOMIZE"]],
  clone: [["0x11", "fork"], ["0x3d0f00", "thread"], ["0x10000011", "CLONE_NEWUSER"], ["0x20011", "CLONE_NEWNS"]],
  socket: [["2", "AF_INET"], ["1", "AF_UNIX"], ["40", "AF_VSOCK"]],
};

const LAYOUT_LABEL: Record<Layout, string> = { linear: "linear", tree: "binary tree" };
const ARCH_VALUE = { x86_64: AUDIT_ARCH_X86_64, i386: AUDIT_ARCH_I386 };

export function stateFrom(props: Props): State {
  const layout: Layout = props.layout === "tree" ? "tree" : "linear";
  const arch = props.arch === "i386" ? "i386" : "x86_64";
  let nr = syscallNumber("getpid");
  if (typeof props.syscall === "number" && Number.isInteger(props.syscall)) nr = props.syscall;
  else if (typeof props.syscall === "string" && props.syscall) {
    nr = /^\d+$/.test(props.syscall) ? Number(props.syscall) : syscallNumber(props.syscall);
    if (nr < 0) nr = syscallNumber("getpid");
  }
  nr = Math.max(0, Math.min(1023, nr));
  const preset = COMMON.find((c) => c.name === syscallName(nr))?.arg;
  const a0 = parseArg(String(props.arg ?? preset ?? "0")) ?? 0n;
  return { layout, arch, nr, args: [a0.toString(), "0", "0", "0", "0", "0"] };
}

export function runState(s: State): Run {
  return run(program(s.layout), { nr: s.nr, arch: ARCH_VALUE[s.arch], args: s.args.map((a) => BigInt(a)) });
}

/** The argument index the executed path loads, or -1. */
export function argIndex(r: Run): number {
  const k = r.loads.find((x) => x >= 16);
  return k === undefined ? -1 : (k - 16) >> 3;
}

const hex64 = (v: bigint) => `0x${v.toString(16)}`;
const ns = (v: number) => `${num(v, 1)} ns`;
const label = (s: State) => {
  const n = s.arch === "x86_64" ? syscallName(s.nr) : "";
  return n ? `${n} (nr ${s.nr})` : `nr ${s.nr}`;
};

/** The action, the instruction count and the cache decision. */
export function verdictHtml(s: State): string {
  const prog = program(s.layout);
  const arch = ARCH_VALUE[s.arch];
  const r = runState(s);
  const c = cacheLookup(prog, s.nr, arch);
  const ai = argIndex(r);
  const argText = ai >= 0 ? `, args[${ai}] = ${hex64(BigInt(s.args[ai]))}` : "";
  const total = prog.length;
  const filterAct = actionName(r.ret);
  const shown = c.allow ? "ALLOW" : filterAct;
  const tone = c.allow ? "allow" : actionTone(r.ret);
  let cacheLine: string;
  if (c.reason === "uprobe") {
    cacheLine = `Action cache: hit. Linux 6.18 never filters uretprobe and uprobe on x86_64, so the kernel allows it without running the filter, which alone would return ${filterAct}.`;
  } else if (c.allow) {
    cacheLine = `Action cache: hit. With only nr and arch known the filter reaches RET ALLOW at pc ${c.pc}, so the kernel allows this number without running it.`;
  } else if (c.reason === "load") {
    cacheLine = `Action cache: miss. The path loads ${field(prog[c.pc].k)} at pc ${c.pc}, which is not constant, so the filter runs on every call.`;
  } else if (c.reason === "range") {
    cacheLine = `Action cache: miss. The cache has one bit for each number from 0 to ${NR_SYSCALLS - 1}; any other number runs the filter.`;
  } else if (c.reason === "ret") {
    cacheLine = `Action cache: miss. The result from nr and arch alone is ${actionName(c.ret!)}; only ALLOW is cached, so the filter runs on every call.`;
  } else {
    cacheLine = `Action cache: miss. The emulator stops at pc ${c.pc}, an instruction it does not model.`;
  }
  const nCache = cacheable(prog, arch);
  const exceptions = nCache.filter((n) => constAllow(prog, n, arch).reason === "uprobe").length;
  const countLine = s.arch === "x86_64"
    ? `${nCache.length - exceptions} of ${NR_SYSCALLS} x86_64 syscall numbers are cached as ALLOW for this profile, plus ${exceptions} (uretprobe, uprobe) that are never filtered.`
    : `No i386 number is cached: the filter's first test rejects any arch other than x86_64.`;
  const ran = c.allow
    ? `The filter does not run. If it did, it would execute ${r.pcs.length} of ${total} instructions and return ${filterAct}.`
    : `The filter executes ${r.pcs.length} of ${total} instructions.`;
  return `<div class="scf-action" data-tone="${tone}"><b>${esc(shown)}</b><span>${esc(label(s))}, ${s.arch}${esc(argText)}</span></div>
<ul class="scf-facts"><li>${esc(ran)}</li><li>${esc(cacheLine)}</li><li>${esc(countLine)}</li></ul>`;
}

/** Every instruction as a cell, in program order; executed ones filled. */
export function stripHtml(s: State): string {
  const prog = program(s.layout);
  const r = runState(s);
  const done = new Set(r.pcs);
  const last = r.pcs[r.pcs.length - 1];
  const tone = actionTone(r.ret);
  const cells = prog.map((ins, pc) => {
    const cls = ["scf-i"];
    if ((ins.code & 7) === 6) cls.push("scf-ret");
    if (done.has(pc)) cls.push(ins.code === 0x20 && ins.k >= 16 ? "scf-xa" : "scf-x");
    if (pc === last) cls.push(`scf-end scf-${tone}`);
    return `<i class="${cls.join(" ")}"></i>`;
  });
  return `<div class="scf-strip" role="img" aria-label="${prog.length} instructions, ${r.pcs.length} executed">${cells.join("")}</div>`;
}

/** The executed path, with long runs of untaken comparisons folded. */
export function traceHtml(s: State): string {
  const prog = program(s.layout);
  const r = runState(s);
  const lb = loadedBefore(prog, r.pcs);
  const rows: string[] = [];
  const line = (i: number) => {
    const pc = r.pcs[i];
    const ins = prog[pc];
    let out = "";
    if ((ins.code & 7) === 5 && (ins.code & 0xf0) !== 0) {
      const next = r.pcs[i + 1];
      out = ins.jt === ins.jf ? "" : next === pc + 1 + ins.jt ? "true" : "false";
    }
    return `<li><span class="scf-pc">${pc}</span><code>${esc(disasm(ins, pc, lb[i]))}</code><span class="scf-out">${out}</span></li>`;
  };
  // A fall-through comparison: a conditional jump whose next executed pc is pc + 1.
  const fall = (i: number) => {
    const pc = r.pcs[i];
    const ins = prog[pc];
    return (ins.code & 7) === 5 && (ins.code & 0xf0) !== 0 && r.pcs[i + 1] === pc + 1;
  };
  for (let i = 0; i < r.pcs.length; i++) {
    let j = i;
    while (j < r.pcs.length - 1 && fall(j)) j++;
    if (j - i >= 6) {
      rows.push(line(i));
      rows.push(`<li class="scf-fold"><span class="scf-pc"></span><span>${j - i - 2} more comparisons, all false (pc ${r.pcs[i + 1]} to ${r.pcs[j - 2]})</span></li>`);
      rows.push(line(j - 1));
      i = j - 1;
    } else rows.push(line(i));
  }
  return `<ol class="scf-trace">${rows.join("")}</ol>`;
}

const CELL_LABEL: Record<Cell, string> = {
  cached: "ALLOW, cached",
  args: "rule tests an argument",
  errno: "ERRNO, filter runs",
  none: "no syscall, ERRNO",
  uprobe: "never filtered",
  kill: "KILL_THREAD",
};

/** All 470 syscall numbers, colored by what the profile does with them. */
export function overviewHtml(s: State): string {
  const cells = overview(program(s.layout), ARCH_VALUE[s.arch]);
  const present = new Set(cells);
  const legend = (Object.keys(CELL_LABEL) as Cell[])
    .filter((c) => present.has(c))
    .map((c) => `<span><i class="scf-c scf-${c}"></i>${esc(CELL_LABEL[c])} (${cells.filter((x) => x === c).length})</span>`)
    .join("");
  const grid = cells.map((c, nr) => `<i class="scf-c scf-${c}${nr === s.nr ? " scf-sel" : ""}" data-nr="${nr}"></i>`).join("");
  return `<div class="scf-legend">${legend}</div><div class="scf-map">${grid}</div>`;
}

export const mapHead = (s: State): string => `${s.arch} syscall numbers 0 to ${NR_SYSCALLS - 1}, all arguments 0 (click one to pick it)`;

/** The name shown beside the number input; only x86_64 numbers are named. */
export const sysLabel = (s: State): string => (s.arch === "x86_64" ? syscallName(s.nr) || "unassigned" : "i386 number");

/** Medians measured on Linux 6.18, with the selected layout's column marked. */
export function measuredHtml(s: State): string {
  const perso = (l: Layout) => run(program(l), { nr: syscallNumber("personality"), arch: AUDIT_ARCH_X86_64, args: [0xffffffffn, 0n, 0n, 0n, 0n, 0n] }).pcs.length;
  const col = (l: Layout) => (s.layout === l ? ` class="scf-on"` : "");
  return `<table class="scf-table"><thead><tr><th>time per call</th><th>no filter</th><th${col("linear")}>linear</th><th${col("tree")}>binary tree</th></tr></thead><tbody>
<tr><td>getpid</td><td class="scf-n">${ns(MEASURED.getpidNone)}</td><td class="scf-n${s.layout === "linear" ? " scf-on" : ""}">${ns(MEASURED.getpid.linear)}<small>cached</small></td><td class="scf-n${s.layout === "tree" ? " scf-on" : ""}">${ns(MEASURED.getpid.tree)}<small>cached</small></td></tr>
<tr><td>personality(0xffffffff)</td><td class="scf-n">${ns(MEASURED.personalityNone)}</td><td class="scf-n${s.layout === "linear" ? " scf-on" : ""}">${ns(MEASURED.personality.linear)}<small>${perso("linear")} insns</small></td><td class="scf-n${s.layout === "tree" ? " scf-on" : ""}">${ns(MEASURED.personality.tree)}<small>${perso("tree")} insns</small></td></tr>
</tbody></table>`;
}

export function argChipsHtml(s: State, disabled: boolean): string {
  const presets = ARG_PRESETS[syscallName(s.nr)] ?? [];
  return presets
    .map(([v, l], i) => `<button type="button" name="argp${i}" data-value="${esc(v)}" class="scf-chip" aria-pressed="${s.arch === "x86_64" && BigInt(v) === BigInt(s.args[0])}"${disabled ? " disabled" : ""}>${esc(l)}</button>`)
    .join("");
}

export function render(props: Props): string {
  const s = stateFrom(props);
  const r = runState(s);
  const ai = argIndex(r);
  const chips = COMMON.map((c) => `<button type="button" name="sys-${c.name}" class="scf-chip" aria-pressed="${syscallNumber(c.name) === s.nr}" disabled>${c.name}</button>`).join("");
  const seg = (name: string, value: string, text: string, on: boolean) => `<button type="button" name="${name}" data-value="${value}" class="scf-seg" aria-pressed="${on}" disabled>${esc(text)}</button>`;
  const caption = props.caption ?? "Docker's default seccomp profile (moby v28.0.0, x86_64) as compiled by libseccomp 2.5.5, run by a classic BPF interpreter in the page. Timings: medians of 5 runs on Linux 6.18, Xeon 2.1 GHz.";
  return `<figure class="scf" data-state="${esc(JSON.stringify(s))}">
<div class="scf-controls">
<div class="scf-chips" role="group" aria-label="System call">${chips}</div>
<div class="scf-row">
<label class="scf-field"><span>nr</span><input type="number" name="nr" min="0" max="1023" step="1" value="${s.nr}" disabled><output name="sysname">${esc(sysLabel(s))}</output></label>
<label class="scf-field scf-argfield" data-part="argrow"${ai < 0 ? " hidden" : ""}><span data-part="argname">args[${Math.max(ai, 0)}]</span><input type="text" name="arg" value="${hex64(BigInt(s.args[Math.max(ai, 0)]))}" spellcheck="false" autocomplete="off" disabled></label>
<span class="scf-chips scf-argchips" data-part="argchips"${ai < 0 ? " hidden" : ""}>${argChipsHtml(s, true)}</span>
</div>
<div class="scf-row">
<span class="scf-segs" role="group" aria-label="Layout">${seg("layout-linear", "linear", `linear, ${program("linear").length} insns`, s.layout === "linear")}${seg("layout-tree", "tree", `binary tree, ${program("tree").length} insns`, s.layout === "tree")}</span>
<span class="scf-segs" role="group" aria-label="Architecture">${seg("arch-x86_64", "x86_64", "x86_64", s.arch === "x86_64")}${seg("arch-i386", "i386", "i386", s.arch === "i386")}</span>
</div>
</div>
<div class="scf-verdict" data-part="verdict" aria-live="polite">${verdictHtml(s)}</div>
<div class="scf-head">Program, pc 0 at top left</div>
<div data-part="strip">${stripHtml(s)}</div>
<div class="scf-head">Executed path</div>
<div class="scf-tracebox" data-part="trace">${traceHtml(s)}</div>
<div class="scf-head" data-part="maphead">${mapHead(s)}</div>
<div data-part="overview">${overviewHtml(s)}</div>
<div class="scf-head">Measured on Linux 6.18</div>
<div class="scf-tablebox" data-part="measured">${measuredHtml(s)}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
