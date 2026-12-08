// Replay of a recorded strace of `sh -c 'ls /etc | wc -l'`, free of the DOM.
// The steps are real system calls (content/.../3-the-programming-interface-
// experiments/figure.json, made by trace_to_json.py from strace -f -ttt -y).
// Everything the figure shows is computed here from those lines: which
// processes exist, each one's descriptor table, the bytes in the pipe and
// which descriptors still refer to each of its ends.

import data from "../../../../../../content/systems/operating-systems/kernels-and-processes/3-the-programming-interface-experiments/figure.json";

export type RunKey = "reader-first" | "writer-first";
export const RUNS: RunKey[] = ["reader-first", "writer-first"];

export interface Step {
  t_us: number;
  pid: number;
  phase: "call" | "begin" | "end";
  text: string;
}

export interface Run {
  source: string;
  shell_pid: number;
  steps: Step[];
}

export interface TraceData {
  command: string;
  init_fds: Record<string, string>;
  summary: { runs: number; "reader-first": number; "writer-first": number };
  runs: Record<RunKey, Run>;
}

export const DATA = data as TraceData;

/** What a descriptor refers to: a named file, or one end of a pipe. */
export type Obj = { kind: "file"; name: string } | { kind: "r" | "w"; pipe: string };

export type ProcState = "live" | "blocked:read" | "blocked:wait4" | `zombie:${number}` | "reaped";

export interface Proc {
  pid: number;
  parent: number | null;
  prog: string;
  state: ProcState;
  fds: Record<number, Obj>;
}

export interface PipeState {
  id: string;
  bytes: number;
  /** [pid, fd] for every live descriptor on each end */
  readers: [number, number][];
  writers: [number, number][];
}

export interface Snapshot {
  procs: Proc[];
  pipes: PipeState[];
  files: Record<string, number>;
}

export interface Call {
  name: string;
  args: string[];
  ret: string | null;
}

/** Splits a strace line into name, top-level arguments and return value. */
export function parseCall(text: string): Call {
  const open = text.indexOf("(");
  const name = text.slice(0, open);
  const args: string[] = [];
  let depth = 0;
  let quote = false;
  let start = open + 1;
  let i = open + 1;
  for (; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === '"') quote = false;
      continue;
    }
    if (c === '"') quote = true;
    else if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") depth--;
    else if (c === ")") {
      if (depth === 0) break;
      depth--;
    } else if (c === "," && depth === 0) {
      args.push(text.slice(start, i).trim());
      start = i + 1;
    } else if (c === "<" && depth === 0) {
      // -y annotation such as 3<pipe:[21353]>: skip to its closing >
      i = text.indexOf(">", i);
    }
  }
  const last = text.slice(start, i).trim();
  if (last) args.push(last);
  const rest = text.slice(i + 1);
  const eq = rest.indexOf("= ");
  return { name, args, ret: eq >= 0 ? rest.slice(eq + 2).trim() : null };
}

/** A descriptor argument with its strace -y annotation: 3<pipe:[21353]>. */
export function fdArg(arg: string): { fd: number; obj: string | null } {
  const m = /^(-?\d+)(?:<(.*)>)?$/.exec(arg);
  if (!m) throw new Error(`not a descriptor: ${arg}`);
  return { fd: Number(m[1]), obj: m[2] ?? null };
}

const objName = (o: Obj): string => (o.kind === "file" ? o.name : o.pipe);
const gone = (p: Proc) => p.state === "reaped" || p.state.startsWith("zombie");

function clone(s: Snapshot): Snapshot {
  return {
    procs: s.procs.map((p) => ({ ...p, fds: { ...p.fds } })),
    pipes: s.pipes.map((q) => ({ ...q, readers: [...q.readers], writers: [...q.writers] })),
    files: { ...s.files },
  };
}

/** Recounts which live descriptors refer to each pipe end. */
function recount(s: Snapshot): void {
  for (const q of s.pipes) {
    q.readers = [];
    q.writers = [];
    for (const p of s.procs) {
      if (gone(p)) continue;
      for (const [fd, o] of Object.entries(p.fds)) {
        if (o.kind !== "file" && o.pipe === q.id) (o.kind === "r" ? q.readers : q.writers).push([p.pid, Number(fd)]);
      }
    }
  }
}

export function initial(run: Run, init: Record<string, string> = DATA.init_fds): Snapshot {
  const fds: Record<number, Obj> = {};
  const files: Record<string, number> = {};
  for (const [fd, name] of Object.entries(init)) {
    fds[Number(fd)] = { kind: "file", name };
    files[name] = 0;
  }
  return { procs: [{ pid: run.shell_pid, parent: null, prog: "?", state: "live", fds }], pipes: [], files };
}

/**
 * The descriptors strace annotated in a step's arguments whose object differs
 * from the model's table before the step. Empty when the replay agrees with
 * what the kernel reported.
 */
export function mismatches(before: Snapshot, step: Step): string[] {
  const call = parseCall(step.text);
  if (call.name === "pipe2" || call.name === "execve" || call.name === "clone") return [];
  const p = before.procs.find((q) => q.pid === step.pid)!;
  const out: string[] = [];
  for (const a of call.args) {
    const m = /^(-?\d+)<(.*)>$/.exec(a);
    if (!m) continue;
    const o = p.fds[Number(m[1])];
    if (!o || objName(o) !== m[2]) out.push(`${step.pid} fd ${m[1]}: trace ${m[2]}, model ${o ? objName(o) : "closed"}`);
  }
  return out;
}

/** Applies one step to a copy of the state. Throws if the trace contradicts the model. */
export function apply(before: Snapshot, step: Step): Snapshot {
  const s = clone(before);
  const call = parseCall(step.text);
  const p = s.procs.find((q) => q.pid === step.pid);
  if (!p) throw new Error(`unknown pid ${step.pid}`);
  const bad = mismatches(before, step);
  if (bad.length) throw new Error(bad.join("; "));
  const ret = call.ret;
  switch (call.name) {
    case "execve": {
      const path = JSON.parse(call.args[0]) as string;
      p.prog = path.slice(path.lastIndexOf("/") + 1);
      // close-on-exec descriptors would close here; this trace has none
      break;
    }
    case "pipe2": {
      const ends = [...call.args[0].matchAll(/(\d+)<(pipe:\[\d+\])>/g)];
      const id = ends[0][2];
      if (call.args[1].includes("O_CLOEXEC")) throw new Error("O_CLOEXEC pipes are not modelled");
      s.pipes.push({ id, bytes: 0, readers: [], writers: [] });
      p.fds[Number(ends[0][1])] = { kind: "r", pipe: id };
      p.fds[Number(ends[1][1])] = { kind: "w", pipe: id };
      break;
    }
    case "clone": {
      if (call.args.some((a) => a.includes("CLONE_VM") || a.includes("CLONE_FILES"))) throw new Error("only fork-like clones are modelled");
      s.procs.push({ pid: Number(ret), parent: p.pid, prog: p.prog, state: "live", fds: { ...p.fds } });
      break;
    }
    case "close": {
      const { fd } = fdArg(call.args[0]);
      if (ret!.startsWith("0")) {
        if (!(fd in p.fds)) throw new Error(`close of unopened ${fd}`);
        delete p.fds[fd];
      } else if (fd in p.fds) throw new Error(`close(${fd}) failed but ${fd} is open`);
      break;
    }
    case "dup2": {
      const from = fdArg(call.args[0]).fd;
      const to = fdArg(call.args[1]).fd;
      p.fds[to] = p.fds[from];
      break;
    }
    case "write": {
      const o = p.fds[fdArg(call.args[0]).fd];
      const n = Number(ret);
      if (o.kind === "w") s.pipes.find((q) => q.id === o.pipe)!.bytes += n;
      else if (o.kind === "file") s.files[o.name] += n;
      else throw new Error("write to a read end");
      break;
    }
    case "read": {
      const o = p.fds[fdArg(call.args[0]).fd];
      if (o.kind !== "r") throw new Error("only pipe reads are modelled");
      const q = s.pipes.find((x) => x.id === o.pipe)!;
      if (step.phase === "begin") {
        p.state = q.bytes === 0 ? "blocked:read" : "live";
      } else {
        const n = Number(ret);
        if (n > q.bytes) throw new Error(`read ${n} of ${q.bytes} bytes`);
        if (n === 0 && (q.bytes > 0 || before.pipes.find((x) => x.id === q.id)!.writers.length > 0)) throw new Error("EOF with data or a writer");
        q.bytes -= n;
        p.state = "live";
      }
      break;
    }
    case "wait4": {
      if (step.phase === "begin") {
        p.state = "blocked:wait4";
      } else {
        p.state = "live";
        const got = Number(ret!.split(" ")[0]);
        if (got > 0) {
          const c = s.procs.find((x) => x.pid === got);
          if (!c || c.parent !== p.pid || !c.state.startsWith("zombie")) throw new Error(`wait4 returned ${got}, not a zombie child`);
          c.state = "reaped";
        }
      }
      break;
    }
    case "exit_group": {
      p.fds = {};
      p.state = `zombie:${Number(call.args[0])}`;
      break;
    }
    default:
      throw new Error(`unmodelled call ${call.name}`);
  }
  recount(s);
  return s;
}

/** The state after each step. */
export function replay(run: Run, init?: Record<string, string>): Snapshot[] {
  const out: Snapshot[] = [];
  let s = initial(run, init);
  for (const step of run.steps) {
    s = apply(s, step);
    out.push(s);
  }
  return out;
}

/** Processes in the order they were created, over the whole run. */
export function pidsOf(run: Run): number[] {
  const pids = [run.shell_pid];
  for (const st of run.steps) {
    const c = parseCall(st.text);
    if (c.name === "clone") pids.push(Number(c.ret));
  }
  return pids;
}

/** The trace line without -y annotations, addresses or the environment. */
export function display(text: string): string {
  return text
    .replace(/(-?\d+)<[^>]*>/g, "$1")
    .replace(/child_stack=NULL, /, "")
    .replace(/, child_tidptr=0x[0-9a-f]+/, "")
    .replace(/0x[0-9a-f]+ \/\* \d+ vars \*\//, "envp")
    .replace(/\s+= /, " = ");
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const commas = (n: number) => n.toLocaleString("en-US");

/** A process's name for the reader: its program, or "child N" before a forked child execs. */
export function procName(s: Snapshot, pid: number): string {
  const p = s.procs.find((q) => q.pid === pid)!;
  return p.parent !== null && p.prog === "sh" ? `child ${pid}` : p.prog;
}

function describeFds(p: Proc): string {
  const parts: string[] = [];
  for (const fd of [0, 1]) {
    const o = p.fds[fd];
    if (o && o.kind !== "file") parts.push(`descriptor ${fd} on the pipe's ${o.kind === "r" ? "read" : "write"} end`);
  }
  return parts.join(" and ");
}

/** A sentence or two on what step i did, computed from the states around it. */
export function narrate(run: Run, snaps: Snapshot[], i: number): string {
  const step = run.steps[i];
  const call = parseCall(step.text);
  const before = i === 0 ? initial(run) : snaps[i - 1];
  const after = snaps[i];
  const p0 = before.procs.find((p) => p.pid === step.pid)!;
  const p1 = after.procs.find((p) => p.pid === step.pid)!;
  const who = i === 0 ? "sh" : isShellPid(run, step.pid) ? "The shell" : procName(before, step.pid).replace(/^child/, "Child");
  const isShell = isShellPid(run, step.pid);
  const pipe = after.pipes[0];
  switch (call.name) {
    case "execve":
      if (isShell)
        return `The shell, dash, starts with descriptors 0, 1 and 2 already open on /dev/null, out.txt and err.txt, inherited from the process that started it.`;
      return `execve replaces the child's program with ${p1.prog}. The descriptor table survives the call, so ${p1.prog} starts with ${describeFds(p1)}.`;
    case "pipe2": {
      const ends = [...call.args[0].matchAll(/(\d+)</g)].map((m) => m[1]);
      return `pipe2 creates a pipe. Its read end becomes descriptor ${ends[0]} and its write end descriptor ${ends[1]}, the lowest numbers not in use.`;
    }
    case "clone":
      return `fork, which glibc implements as clone with SIGCHLD and no CLONE_VM, creates process ${call.ret}. The child gets a copy of the address space and of the descriptor table, so the pipe now has ${plural(pipe.readers.length, "read end")} and ${plural(pipe.writers.length, "write end")} open.`;
    case "close": {
      const { fd } = fdArg(call.args[0]);
      if (!call.ret!.startsWith("0")) return `close(${fd}) fails with EBADF because no descriptor ${fd} is open. The shell carries on.`;
      const o = p0.fds[fd];
      if (o.kind === "file") return `${who} closes descriptor ${fd} (${o.name}).`;
      const end = o.kind === "r" ? "read" : "write";
      const left = o.kind === "r" ? pipe.readers.length : pipe.writers.length;
      let tail = "";
      if (o.kind === "w" && left === 0)
        tail =
          pipe.bytes > 0
            ? ` No write end is left, so once the ${commas(pipe.bytes)} buffered bytes are read, the next read returns 0, end of file.`
            : " No write end is left, so a read of the empty pipe returns 0, end of file.";
      else if (isShell && o.kind === "w" && run.steps.slice(i + 1).some((s) => s.pid === step.pid && parseCall(s.text).name === "clone"))
        tail = " The next child the shell forks will not inherit a write end, so it can see end of file.";
      else if (left === 0 && pipe.writers.length === 0) tail = " No descriptor refers to the pipe any more, so the kernel frees it.";
      return `${who} closes descriptor ${fd}, its reference to the pipe's ${end} end. ${end === "read" ? "Read" : "Write"} ends still open: ${left}.${tail}`;
    }
    case "dup2": {
      const from = fdArg(call.args[0]).fd;
      const to = fdArg(call.args[1]).fd;
      const prev = p0.fds[to];
      const o = p0.fds[from];
      const what = o.kind === "file" ? o.name : `the pipe's ${o.kind === "r" ? "read" : "write"} end`;
      return `dup2 makes descriptor ${to} refer to ${what}, as ${from} does, closing ${prev && prev.kind === "file" ? prev.name : "its old object"} in this process first. Descriptor ${from} is now a second reference to the same end.`;
    }
    case "write": {
      const fd = fdArg(call.args[0]).fd;
      const o = p0.fds[fd];
      const n = Number(call.ret);
      if (o.kind === "file") return `${who} writes its result, ${plural(n, "byte")}, to descriptor ${fd} (${o.name}).`;
      const blocked = before.procs.filter((p) => p.state === "blocked:read");
      return `${who} writes ${commas(n)} bytes to descriptor ${fd}. The kernel copies them into the pipe's buffer, which has room for 65,536, and the write returns at once.${blocked.length ? ` The kernel wakes ${blocked[0].prog}, blocked in read.` : ""}`;
    }
    case "read": {
      const qb = before.pipes[0];
      if (step.phase === "begin") {
        return qb.bytes === 0 && qb.writers.length > 0
          ? `${who} calls read on descriptor 0. The pipe is empty and a write end is still open, so the kernel blocks it until data arrives or the last write end closes.`
          : `${who} calls read on descriptor 0.`;
      }
      const n = Number(call.ret);
      if (n === 0) return `read returns 0. The pipe is empty and no descriptor refers to its write end, which ${who} takes as end of file.`;
      const writer = [...run.steps.slice(0, i)].reverse().find((s) => parseCall(s.text).name === "write" && s.pid !== step.pid);
      const wp = writer ? before.procs.find((p) => p.pid === writer.pid)! : null;
      const note =
        wp && wp.state === "reaped"
          ? ` ${wp.prog} has already exited and been reaped; the bytes waited in the kernel's buffer.`
          : wp && wp.state.startsWith("zombie")
            ? ` ${wp.prog} has already exited; the bytes waited in the kernel's buffer.`
            : wp && qb.writers.length === 0
              ? ` ${wp.prog} has already closed its write end; the bytes stay readable.`
              : "";
      return `read returns ${commas(n)} bytes${n === qb.bytes ? ", everything the pipe held" : ""}.${note}`;
    }
    case "wait4": {
      if (step.phase === "begin") return `The shell calls wait4 for any child (pid −1). None has exited, so it blocks.`;
      const got = Number(call.ret!.split(" ")[0]);
      if (got < 0) return `wait4 with WNOHANG returns ECHILD: the shell has no children left.`;
      const c = before.procs.find((p) => p.pid === got)!;
      const code = c.state.split(":")[1];
      const pre = step.phase === "call" ? `${c.prog} has already exited, so wait4 returns at once with` : `wait4 returns`;
      return `${pre} pid ${got} (${c.prog}) and exit status ${code}, and the kernel frees the zombie's remaining process state.`;
    }
    case "exit_group": {
      const held = Object.entries(p0.fds).map(([fd, o]) => `${fd} (${o.kind === "file" ? o.name : `pipe ${o.kind === "r" ? "read" : "write"} end`})`);
      const closes = held.length ? ` The kernel closes the descriptors it still held, ${held.join(", ")}, frees its memory` : " It holds no descriptors. The kernel frees its memory";
      return `${who} calls exit_group(${call.args[0]}).${closes} and keeps the exit status in a zombie until ${isShell ? "its own parent (strace)" : "the shell"} waits for it.`;
    }
  }
  return display(step.text);
}

function isShellPid(run: Run, pid: number): boolean {
  return pid === run.shell_pid;
}

export function stateLabel(s: ProcState): string {
  if (s === "live") return "runnable";
  if (s === "blocked:read") return "blocked in read";
  if (s === "blocked:wait4") return "blocked in wait4";
  if (s === "reaped") return "reaped";
  return `zombie, status ${s.split(":")[1]}`;
}
