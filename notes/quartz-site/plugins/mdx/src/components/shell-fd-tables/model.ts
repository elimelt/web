// The shell descriptor tables' model: parses a one-line shell command, plans
// the system calls a shell makes for it, and replays those calls on each
// process's file-descriptor table. Nothing here touches the DOM.
//
// Two planners:
// - "paper": the Shell of Ritchie and Thompson's paper with today's calls.
//   The shell creates pipes and forks; each child rearranges its own
//   descriptors with dup2 and close, then executes the command.
// - "dash": what dash 0.5.12 does, as recorded with strace: for a simple
//   command run in the foreground it redirects its own descriptors before
//   forking, saving the old ones at 10 and up (fcntl F_DUPFD) and restoring
//   them after the wait. In a pipeline, or with &, the children redirect, and
//   a shell without job control gives the first command of a background job
//   /dev/null as standard input (POSIX). dash holds the script it reads at
//   descriptor 10; descriptors 10 and up are the shell's own and not drawn.

export type Mode = "paper" | "dash";

export interface Redir {
  fd: number;
  op: "<" | ">" | ">>" | ">&";
  /** A file name, or the descriptor to duplicate for >&. */
  target: string;
}
export interface Cmd {
  argv: string[];
  redirs: Redir[];
}
export interface Line {
  cmds: Cmd[];
  background: boolean;
}

export const LIMITS = { cmds: 4, redirs: 4, length: 80 };

export type Parse = { ok: true; line: Line } | { ok: false; why: string };

/** Parses words, |, a trailing &, and redirections [n]<f, [n]>f, [n]>>f, [n]>&m. */
export function parse(text: string): Parse {
  const src = text.trim();
  if (!src) return { ok: false, why: "Type a command." };
  if (src.length > LIMITS.length) return { ok: false, why: `Keep the line under ${LIMITS.length} characters.` };
  if (/["'`$\\;()*?{}~]/.test(src)) return { ok: false, why: "Quotes, variables, globs, ; and subshells are not modelled; use plain words, <, >, >>, n>&m, | and a final &." };
  const tokens: string[] = [];
  const re = /\s*(\d?>>|\d?>&|\d?[<>]|\||&|[^\s<>|&]+)/y;
  let m: RegExpExecArray | null;
  re.lastIndex = 0;
  while (re.lastIndex < src.length && (m = re.exec(src))) tokens.push(m[1]);
  if (re.lastIndex < src.trimEnd().length) return { ok: false, why: "Could not read the line." };
  let background = false;
  if (tokens[tokens.length - 1] === "&") {
    background = true;
    tokens.pop();
  }
  if (tokens.includes("&")) return { ok: false, why: "& may only end the line." };
  const cmds: Cmd[] = [{ argv: [], redirs: [] }];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const cmd = cmds[cmds.length - 1];
    if (t === "|") {
      if (!cmd.argv.length) return { ok: false, why: "Each side of | needs a command." };
      cmds.push({ argv: [], redirs: [] });
      continue;
    }
    const r = /^(\d?)(>>|>&|<|>)$/.exec(t);
    if (r) {
      const op = r[2] as Redir["op"];
      const fd = r[1] ? Number(r[1]) : op === "<" ? 0 : 1;
      const target = tokens[i + 1];
      if (!target || /^[<>|&]|^\d?[<>]/.test(target)) return { ok: false, why: `${t} needs a ${op === ">&" ? "descriptor" : "file name"} after it.` };
      if (op === ">&" && !/^\d$/.test(target)) return { ok: false, why: `${t} takes a descriptor number, as in 2>&1.` };
      if (cmd.redirs.length >= LIMITS.redirs) return { ok: false, why: `At most ${LIMITS.redirs} redirections per command.` };
      cmd.redirs.push({ fd, op, target });
      i++;
      continue;
    }
    cmd.argv.push(t);
  }
  if (!cmds[cmds.length - 1].argv.length) return { ok: false, why: cmds.length > 1 ? "Each side of | needs a command." : "Type a command name." };
  if (cmds.length > LIMITS.cmds) return { ok: false, why: `At most ${LIMITS.cmds} commands in a pipeline.` };
  return { ok: true, line: { cmds, background } };
}

// ---- Calls. The same shapes as the recorded strace fixture.

export type Call =
  | { call: "pipe"; ret: [number, number] }
  | { call: "fork"; ret: string }
  | { call: "close"; fd: number }
  | { call: "dup2"; from: number; to: number }
  | { call: "open"; path: string; mode: "r" | "w" | "a"; ret: number }
  | { call: "save"; fd: number; ret: number }
  | { call: "exec"; argv: string[] }
  | { call: "wait"; ret: string };

export interface Proc {
  name: string;
  /** Index of the command it runs; -1 for the shell. */
  cmd: number;
  calls: Call[];
  /** For a child: the number of shell calls made before the fork that created it. */
  forkedAfter: number;
}

// ---- Descriptor tables.

export type Obj =
  | { kind: "tty"; id: string }
  | { kind: "script"; id: string }
  | { kind: "null"; id: string }
  | { kind: "file"; id: string; path: string; mode: "r" | "w" | "a" }
  | { kind: "pipe"; id: string; pipe: number; end: "r" | "w" };

export type Table = Map<number, Obj>;

const TTY: Obj = { kind: "tty", id: "tty" };
const SCRIPT: Obj = { kind: "script", id: "script" };

export function initialTable(mode: Mode): Table {
  const t: Table = new Map([
    [0, TTY],
    [1, TTY],
    [2, TTY],
  ]);
  if (mode === "dash") t.set(10, SCRIPT);
  return t;
}

const lowest = (t: Table, from = 0): number => {
  let fd = from;
  while (t.has(fd)) fd++;
  return fd;
};

/** Plans the calls and replays them; tables[p][k] is process p's table after its k-th call (k = -1 at start). */
export interface Plan {
  procs: Proc[];
  /** tables[p][k + 1] is the table after call k; tables[p][0] the table it starts with. */
  tables: Table[][];
  objects: Obj[];
}

export function plan(line: Line, mode: Mode): Plan {
  const shell: Proc = { name: "shell", cmd: -1, calls: [], forkedAfter: 0 };
  const procs: Proc[] = [shell];
  const tables: Table[][] = [[initialTable(mode)]];
  const objects: Obj[] = [TTY];
  let opens = 0;
  let pipes = 0;
  const cur = (p: number) => tables[p][tables[p].length - 1];

  /** Applies one call to process p's table and records it. */
  const apply = (p: number, c: Call) => {
    const t = new Map(cur(p));
    switch (c.call) {
      case "pipe": {
        pipes++;
        const r: Obj = { kind: "pipe", id: `pipe${pipes}r`, pipe: pipes, end: "r" };
        const w: Obj = { kind: "pipe", id: `pipe${pipes}w`, pipe: pipes, end: "w" };
        objects.push(r, w);
        t.set(c.ret[0], r);
        t.set(c.ret[1], w);
        break;
      }
      case "close":
        t.delete(c.fd);
        break;
      case "dup2":
        if (c.from !== c.to) t.set(c.to, t.get(c.from)!);
        if (c.from >= 10) t.delete(c.from); // dash closes a saved descriptor when it restores it
        break;
      case "save":
        t.set(c.ret, t.get(c.fd)!);
        break;
      case "open": {
        opens++;
        const o: Obj = c.path === "/dev/null" ? { kind: "null", id: `null${opens}` } : { kind: "file", id: `file${opens}`, path: c.path, mode: c.mode };
        objects.push(o);
        t.set(c.ret, o);
        break;
      }
      default:
        break;
    }
    procs[p].calls.push(c);
    tables[p].push(t);
  };

  const open = (p: number, path: string, m: "r" | "w" | "a"): number => {
    const fd = lowest(cur(p));
    apply(p, { call: "open", path, mode: m, ret: fd });
    return fd;
  };

  const modeOf = (op: Redir["op"]): "r" | "w" | "a" => (op === "<" ? "r" : op === ">>" ? "a" : "w");

  /** A child applying its own redirections: open, then move into place. */
  const childRedir = (p: number, r: Redir) => {
    if (r.op === ">&") {
      const from = Number(r.target);
      if (from !== r.fd) apply(p, { call: "dup2", from, to: r.fd });
      return;
    }
    const f = open(p, r.target, modeOf(r.op));
    if (f !== r.fd) {
      apply(p, { call: "dup2", from: f, to: r.fd });
      apply(p, { call: "close", fd: f });
    }
  };

  const fork = (cmd: number): number => {
    const name = `child ${procs.length}`;
    apply(0, { call: "fork", ret: name });
    procs.push({ name, cmd, calls: [], forkedAfter: shell.calls.length });
    // The child starts with a copy of the shell's table (the fork itself is the shell's call).
    tables.push([new Map(cur(0))]);
    return procs.length - 1;
  };

  const { cmds, background } = line;

  if (mode === "dash" && cmds.length === 1 && !background) {
    // The shell redirects itself, forks, waits and restores.
    const saved = new Map<number, number | null>();
    const save = (fd: number) => {
      if (saved.has(fd)) return;
      if (cur(0).has(fd)) {
        const to = lowest(cur(0), 10);
        apply(0, { call: "save", fd, ret: to });
        saved.set(fd, to);
      } else saved.set(fd, null);
    };
    for (const r of cmds[0].redirs) {
      if (r.op === ">&") {
        const from = Number(r.target);
        save(r.fd);
        if (from !== r.fd) apply(0, { call: "dup2", from, to: r.fd });
        continue;
      }
      const f = lowest(cur(0));
      apply(0, { call: "open", path: r.target, mode: modeOf(r.op), ret: f });
      if (f !== r.fd) {
        save(r.fd);
        apply(0, { call: "dup2", from: f, to: r.fd });
        apply(0, { call: "close", fd: f });
      } else saved.set(r.fd, saved.get(r.fd) ?? null);
    }
    const child = fork(0);
    apply(child, { call: "exec", argv: cmds[0].argv });
    apply(0, { call: "wait", ret: procs[child].name });
    for (const fd of [...saved.keys()].sort((a, b) => a - b)) {
      const s = saved.get(fd)!;
      if (s === null) apply(0, { call: "close", fd });
      else apply(0, { call: "dup2", from: s, to: fd });
    }
    return { procs, tables, objects };
  }

  let prevfd = -1;
  let pip: [number, number] = [-1, -1];
  const children: number[] = [];
  cmds.forEach((cmd, i) => {
    pip = [pip[0], -1];
    if (i < cmds.length - 1) {
      const t = cur(0);
      const r = lowest(t);
      const w = lowest(new Map([...t, [r, TTY]]));
      pip = [r, w];
      apply(0, { call: "pipe", ret: [r, w] });
    }
    const c = fork(i);
    children.push(c);
    if (mode === "dash" && background && i === 0) {
      apply(c, { call: "close", fd: 0 });
      open(c, "/dev/null", "r");
    }
    if (pip[1] >= 0) apply(c, { call: "close", fd: pip[0] });
    if (prevfd > 0) {
      apply(c, { call: "dup2", from: prevfd, to: 0 });
      apply(c, { call: "close", fd: prevfd });
    }
    if (pip[1] > 1) {
      apply(c, { call: "dup2", from: pip[1], to: 1 });
      apply(c, { call: "close", fd: pip[1] });
    }
    for (const r of cmd.redirs) childRedir(c, r);
    apply(c, { call: "exec", argv: cmd.argv });
    if (prevfd >= 0) apply(0, { call: "close", fd: prevfd });
    prevfd = pip[0];
    if (pip[1] >= 0) apply(0, { call: "close", fd: pip[1] });
  });
  if (!background) for (const c of children) apply(0, { call: "wait", ret: procs[c].name });
  return { procs, tables, objects };
}

/** The descriptors a process holds below 10, the ones a program can see. */
export const visible = (t: Table): number[] => [...t.keys()].filter((fd) => fd < 10).sort((a, b) => a - b);

export function describeObj(o: Obj): string {
  switch (o.kind) {
    case "tty":
      return "terminal";
    case "script":
      return "the shell's script";
    case "null":
      return "/dev/null";
    case "file":
      return `${o.path} (${o.mode === "r" ? "read" : o.mode === "a" ? "append" : "write"})`;
    case "pipe":
      return `pipe ${o.pipe}, ${o.end === "r" ? "read end" : "write end"}`;
  }
}

export function callText(c: Call): string {
  switch (c.call) {
    case "pipe":
      return `pipe() = [${c.ret[0]}, ${c.ret[1]}]`;
    case "fork":
      return `fork() = ${c.ret}`;
    case "close":
      return `close(${c.fd})`;
    case "dup2":
      return `dup2(${c.from}, ${c.to})`;
    case "open":
      return `open("${c.path}", ${c.mode === "r" ? "O_RDONLY" : c.mode === "a" ? "O_WRONLY|O_APPEND" : "O_WRONLY|O_TRUNC"}) = ${c.ret}`;
    case "save":
      return `fcntl(${c.fd}, F_DUPFD, 10) = ${c.ret}`;
    case "exec":
      return `exec(${c.argv.map((a) => `"${a}"`).join(", ")})`;
    case "wait":
      return `wait() = ${c.ret}`;
  }
}

export const EXAMPLES = [
  "ls > there",
  "cat < in.txt | wc -l > count.txt",
  "ls | sort -r | head -n 3",
  "ls nosuch > all.txt 2>&1",
  "ls nosuch 2>&1 > all.txt",
  "ls | wc -l &",
];
