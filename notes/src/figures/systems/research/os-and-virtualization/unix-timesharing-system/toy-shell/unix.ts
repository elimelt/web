// A machine with processes, descriptors, pipes, files and a terminal, small
// enough for a page. The shell runs on it as compiled C, one instruction at a
// time; the other programs are generators that make the same system calls.
// No DOM here, so the tests can run it.

import { type Program } from "./cc.ts";

export type Node = { kind: "dir"; at: Map<string, Node>; up: Node | null; name: string } | { kind: "file"; data: string } | { kind: "dev"; dev: "tty" | "null" | "tape" } | { kind: "bin"; name: string };
interface Pipe { data: string; readers: number; writers: number }
/** An open file: shared by every descriptor that was copied from it. */
interface Open { node?: Node; pipe?: Pipe; end?: "read" | "write"; at: number; append: boolean; mode: number; refs: number }

export interface Call { name: string; args: string; ret: string }

interface Vm { prog: Program; pc: number; stack: number[]; mem: DataView; bp: number; sp: number; frames: [number, number][]; inbuf: string; tok: number }
type Ask = [name: "read" | "write" | "open" | "close" | "sleep", a: number | string, b?: number | string];
type Body = Generator<Ask, number, number | string>;

export interface Proc {
  pid: number;
  parent: number;
  name: string;
  vm: Vm | null;
  body: Body | null;
  ask: Ask | null;
  fds: Map<number, Open>;
  cwd: Node & { kind: "dir" };
  state: "run" | "zombie" | "gone";
  code: number;
  errno: string;
  wake: number;
  /** When it ended, in seconds. */
  end: number;
  /** What it was waiting in when it last couldn't go on. */
  waits: string;
  calls: Call[];
  /** Lines of the shell's source it ran before it became another program. */
  lines: Set<number>;
  /** The program it turned into, once it did. */
  ran: string;
}

const BLOCK = Symbol("block");
const MEM = 65536;
const MOST_PROCS = 32;
const MOST_STEPS = 400_000;
const MOST_OUTPUT = 6000;
const PIPE = 4096;

class Fault extends Error {}

const words = { ENOENT: "No such file or directory", EACCES: "Permission denied", EBADF: "Bad file descriptor", EISDIR: "Is a directory", ENOTDIR: "Not a directory", ECHILD: "No child processes", EAGAIN: "Resource temporarily unavailable", EINVAL: "Invalid argument", EFAULT: "Bad address", OK: "Success" } as Record<string, string>;

export interface Report {
  /** Seconds until the shell asked for the next line; null if it never did. */
  prompt: number | null;
  /** Programs still going at that moment. */
  running: string[];
  stuck: string;
}

export class Unix {
  root: Node & { kind: "dir" };
  screen = "";
  tape = "";
  clock = 0;
  procs: Proc[] = [];
  shell: Proc;
  prog: Program;
  steps = 0;
  /** Set when the machine had to be stopped. */
  halted = "";
  #typed: string | null = null;
  #eof = false;
  #next = 10;
  #home: Node & { kind: "dir" };

  constructor(prog: Program, files: Record<string, string>) {
    this.prog = prog;
    this.root = this.#dir("", null);
    for (const b of Object.keys(PROGRAMS).concat("sh")) this.#put(`/bin/${b}`, { kind: "bin", name: b });
    this.#put("/dev/null", { kind: "dev", dev: "null" });
    this.#put("/dev/tty", { kind: "dev", dev: "tty" });
    this.#put("/dev/ppt", { kind: "dev", dev: "tape" });
    for (const [path, data] of Object.entries(files)) this.#put(`/usr/ken/${path}`, { kind: "file", data });
    this.#home = this.#find("/usr/ken", this.root) as Node & { kind: "dir" };
    const tty = (): Open => ({ node: this.#find("/dev/tty", this.root)!, at: 0, append: false, mode: 2, refs: 1 });
    this.shell = this.#proc(0, "sh", new Map([[0, tty()], [1, tty()], [2, tty()]]), this.#home);
    this.shell.vm = this.#boot();
    this.#settle();
  }

  #dir(name: string, up: Node | null): Node & { kind: "dir" } {
    return { kind: "dir", at: new Map(), up, name };
  }

  #put(path: string, node: Node): void {
    const parts = path.split("/").filter(Boolean);
    let d = this.root;
    for (const p of parts.slice(0, -1)) {
      if (!d.at.has(p)) d.at.set(p, this.#dir(p, d));
      d = d.at.get(p) as Node & { kind: "dir" };
    }
    d.at.set(parts.at(-1)!, node);
  }

  #find(path: string, cwd: Node & { kind: "dir" }): Node | null {
    let at: Node = path.startsWith("/") ? this.root : cwd;
    for (const p of path.split("/")) {
      if (at.kind !== "dir") return null;
      if (!p || p === ".") continue;
      const next: Node | null | undefined = p === ".." ? (at.up ?? at) : at.at.get(p);
      if (!next) return null;
      at = next;
    }
    return at;
  }

  path(d: Node & { kind: "dir" }): string {
    return d.up ? `${this.path(d.up as Node & { kind: "dir" }).replace(/\/$/, "")}/${d.name}` : "/";
  }

  /** The text of a file in the home directory, or null. */
  file(path: string): string | null {
    const n = this.#find(path, this.#home);
    return n?.kind === "file" ? n.data : null;
  }

  #boot(): Vm {
    const mem = new DataView(new ArrayBuffer(MEM));
    this.prog.data.forEach((b, i) => mem.setUint8(i, b));
    const bp = Math.ceil(this.prog.data.length / 4) * 4;
    return { prog: this.prog, pc: this.prog.start, stack: [], mem, bp, sp: bp + this.prog.frame, frames: [], inbuf: "", tok: 0 };
  }

  #proc(parent: number, name: string, fds: Map<number, Open>, cwd: Node & { kind: "dir" }): Proc {
    const p: Proc = { pid: this.#next++, parent, name, vm: null, body: null, ask: null, fds, cwd, state: "run", code: 0, errno: "OK", wake: -1, end: -1, waits: "", calls: [], lines: new Set(), ran: "" };
    this.procs.push(p);
    return p;
  }

  // ---- Calls on files

  #fd(p: Proc, open: Open): number {
    let n = 0;
    while (p.fds.has(n)) n++;
    p.fds.set(n, open);
    return n;
  }

  #drop(o: Open): void {
    if (--o.refs || !o.pipe) return;
    if (o.end === "read") o.pipe.readers--;
    else o.pipe.writers--;
  }

  #err(p: Proc, errno: string): number {
    p.errno = errno;
    return -1;
  }

  #open(p: Proc, path: string, mode: number, create: boolean, truncate: boolean, append: boolean): number {
    if (!path) return this.#err(p, "ENOENT");
    let node = this.#find(path, p.cwd);
    const writes = (mode & 3) !== 0;
    if (!node) {
      if (!create) return this.#err(p, "ENOENT");
      const cut = path.lastIndexOf("/");
      const dir = cut < 0 ? p.cwd : this.#find(path.slice(0, cut) || "/", p.cwd);
      const name = path.slice(cut + 1);
      if (!dir || !name) return this.#err(p, "ENOENT");
      if (dir.kind !== "dir") return this.#err(p, "ENOTDIR");
      if (["/", "/bin", "/dev", "/usr"].includes(this.path(dir))) return this.#err(p, "EACCES");
      node = { kind: "file", data: "" };
      dir.at.set(name, node);
    }
    if (node.kind === "dir" && writes) return this.#err(p, "EISDIR");
    if (node.kind === "bin" && writes) return this.#err(p, "EACCES");
    if (node.kind === "file" && truncate) node.data = "";
    return this.#fd(p, { node, at: 0, append, mode, refs: 1 });
  }

  #close(p: Proc, n: number): number {
    const o = p.fds.get(n);
    if (!o) return this.#err(p, "EBADF");
    p.fds.delete(n);
    this.#drop(o);
    return 0;
  }

  #read(p: Proc, n: number, count: number): string | number | typeof BLOCK {
    const o = p.fds.get(n);
    if (!o || o.end === "write" || (!o.pipe && (o.mode & 3) === 1)) return this.#err(p, "EBADF");
    if (o.pipe) {
      if (!o.pipe.data) return o.pipe.writers ? BLOCK : "";
      const s = o.pipe.data.slice(0, count);
      o.pipe.data = o.pipe.data.slice(count);
      return s;
    }
    const node = o.node!;
    if (node.kind === "dir") return this.#err(p, "EISDIR");
    if (node.kind === "dev") {
      if (node.dev !== "tty") return "";
      if (p === this.shell) {
        if (this.#typed === null) return BLOCK;
        const s = this.#typed;
        this.#typed = null;
        return s;
      }
      // Nobody is there to type to a program, so it gets the end of the input.
      if (!this.#eof && this.screen && !this.screen.endsWith("\n")) this.#show("\n");
      this.#eof = true;
      return "";
    }
    if (node.kind === "bin") return "";
    const s = node.data.slice(o.at, o.at + count);
    o.at += s.length;
    return s;
  }

  #show(s: string): void {
    if (this.screen.length > MOST_OUTPUT * 4) this.#halt("Stopped: the output is too long.");
    else this.screen += s;
  }

  #write(p: Proc, n: number, s: string): number | typeof BLOCK {
    const o = p.fds.get(n);
    if (!o || o.end === "read" || (!o.pipe && (o.mode & 3) === 0)) return this.#err(p, "EBADF");
    if (o.pipe) {
      if (!o.pipe.readers) {
        this.#die(p, 141);
        return BLOCK;
      }
      if (o.pipe.data.length + s.length > PIPE && o.pipe.data) return BLOCK;
      o.pipe.data += s;
      return s.length;
    }
    const node = o.node!;
    if (node.kind === "dev") {
      if (node.dev === "tty") this.#show(s);
      else if (node.dev === "tape") this.tape = (this.tape + s).slice(-2000);
      return s.length;
    }
    if (node.kind !== "file") return this.#err(p, "EBADF");
    if (o.append) o.at = node.data.length;
    if (node.data.length + s.length > 50_000) {
      this.#halt("Stopped: the file is too long.");
      return s.length;
    }
    node.data = node.data.slice(0, o.at).padEnd(o.at, "\0") + s + node.data.slice(o.at + s.length);
    o.at += s.length;
    return s.length;
  }

  // ---- Processes

  #die(p: Proc, code: number): void {
    if (p.state !== "run") return;
    p.code = code;
    p.end = this.clock;
    for (const o of p.fds.values()) this.#drop(o);
    p.fds.clear();
    p.state = "zombie";
    // The first process adopts the orphans and collects them at once.
    for (const c of this.procs) if (c.parent === p.pid) {
      c.parent = 1;
      if (c.state === "zombie") c.state = "gone";
    }
    if (p.parent <= 1) p.state = "gone";
  }

  #halt(why: string): void {
    this.halted ||= why;
  }

  #log(p: Proc, name: string, args = "", ret = ""): void {
    if (p.calls.length < 400) p.calls.push({ name, args, ret });
  }

  #exec(p: Proc, file: string, argv: string[]): number {
    const node = this.#find(file.includes("/") ? file : `/bin/${file}`, p.cwd);
    if (!node || !file) return this.#err(p, "ENOENT");
    if (node.kind !== "bin") return this.#err(p, "EACCES");
    this.#log(p, "exec", node.name);
    p.name = p.ran = node.name;
    if (node.name === "sh") {
      p.body = null;
      p.vm = this.#boot();
    } else {
      p.vm = null;
      p.body = PROGRAMS[node.name](argv.slice(1), this, p);
      p.ask = null;
    }
    return 0;
  }

  // ---- The C program's side

  #str(vm: Vm, at: number): string {
    let s = "";
    for (let i = at >>> 0; ; i++) {
      if (i < 16 || i >= MEM) throw new Fault();
      const c = vm.mem.getUint8(i);
      if (!c) return s;
      s += String.fromCharCode(c);
    }
  }

  #poke(vm: Vm, at: number, s: string): void {
    if (at < 16 || at + s.length > MEM) throw new Fault();
    for (let i = 0; i < s.length; i++) vm.mem.setUint8(at + i, s.charCodeAt(i));
  }

  #sys(p: Proc, vm: Vm, name: string, a: number[]): number | typeof BLOCK {
    const log = (args: string, ret: string | number = ""): void => this.#log(p, name, args, String(ret));
    const S = (i: number): string => this.#str(vm, a[i]);
    switch (name) {
      case "fork": {
        if (this.procs.filter((q) => q.state === "run").length >= MOST_PROCS) {
          this.#halt(`Stopped at ${MOST_PROCS} processes.`);
          return this.#err(p, "EAGAIN");
        }
        for (const o of p.fds.values()) o.refs++;
        const c = this.#proc(p.pid, p.name, new Map(p.fds), p.cwd);
        c.vm = { ...vm, mem: new DataView(vm.mem.buffer.slice(0) as ArrayBuffer), frames: vm.frames.map((f) => [...f]), pc: vm.pc + 1, stack: [...vm.stack.slice(0, -1), 0] };
        c.ran = p.ran;
        log("", c.pid);
        return c.pid;
      }
      case "wait":
      case "waitpid": {
        const pid = name === "wait" ? -1 : a[0];
        const kids = this.procs.filter((q) => q.parent === p.pid && q.state !== "gone" && (pid < 0 || q.pid === pid));
        if (!kids.length) {
          log("", -1);
          return this.#err(p, "ECHILD");
        }
        const done = kids.find((q) => q.state === "zombie");
        if (!done) return BLOCK;
        done.state = "gone";
        const status = name === "wait" ? a[0] : a[1];
        if (status) {
          if (status < 16 || status + 4 > MEM) throw new Fault();
          vm.mem.setInt32(status, done.code << 8, true);
        }
        log("", done.pid);
        return done.pid;
      }
      case "_exit":
      case "exit":
        log("");
        this.#die(p, a[0] & 255);
        return BLOCK;
      case "getpid":
        return p.pid;
      case "execvp":
      case "execlp": {
        const argv: string[] = [];
        if (name === "execvp") {
          for (let i = 0; i < 200; i++) {
            const at = a[1] + 4 * i;
            if (at < 16 || at + 4 > MEM) throw new Fault();
            const q = vm.mem.getInt32(at, true);
            if (!q) break;
            argv.push(this.#str(vm, q));
          }
        } else for (const q of a.slice(1)) if (q) argv.push(this.#str(vm, q));
        if (!a[0]) return this.#err(p, "EFAULT");
        return this.#exec(p, S(0), argv) < 0 ? -1 : BLOCK;
      }
      case "open": {
        const r = this.#open(p, S(0), a[1] & 3, !!(a[1] & 64), !!(a[1] & 512), !!(a[1] & 1024));
        log(S(0), r);
        return r;
      }
      case "creat": {
        const r = this.#open(p, S(0), 1, true, true, false);
        log(S(0), r);
        return r;
      }
      case "close": {
        const r = this.#close(p, a[0]);
        log(String(a[0]), r);
        return r;
      }
      case "dup":
      case "dup2": {
        const o = p.fds.get(a[0]);
        let r = -1;
        if (!o || (name === "dup2" && (a[1] < 0 || a[1] > 255))) this.#err(p, "EBADF");
        else {
          o.refs++;
          if (name === "dup") r = this.#fd(p, o);
          else {
            r = a[1];
            const old = p.fds.get(r);
            p.fds.set(r, o);
            if (old) this.#drop(old);
          }
        }
        log(a.join(", "), r);
        return r;
      }
      case "pipe": {
        const pipe: Pipe = { data: "", readers: 1, writers: 1 };
        const r = this.#fd(p, { pipe, end: "read", at: 0, append: false, mode: 0, refs: 1 });
        const w = this.#fd(p, { pipe, end: "write", at: 0, append: false, mode: 1, refs: 1 });
        if (a[0] < 16 || a[0] + 8 > MEM) throw new Fault();
        vm.mem.setInt32(a[0], r, true);
        vm.mem.setInt32(a[0] + 4, w, true);
        log("", `${r}, ${w}`);
        return 0;
      }
      case "chdir": {
        const n = this.#find(S(0), p.cwd);
        const r = !n || !S(0) ? this.#err(p, "ENOENT") : n.kind !== "dir" ? this.#err(p, "ENOTDIR") : 0;
        if (!r) p.cwd = n as Node & { kind: "dir" };
        log(S(0), r);
        return r;
      }
      case "read": {
        const s = this.#read(p, a[0], a[2]);
        if (s === BLOCK) return BLOCK;
        if (typeof s === "string") this.#poke(vm, a[1], s);
        const r = typeof s === "string" ? s.length : -1;
        log(String(a[0]), r);
        return r;
      }
      case "write": {
        if (a[1] < 16 || a[2] < 0 || a[1] + a[2] > MEM) throw new Fault();
        let s = "";
        for (let i = 0; i < a[2]; i++) s += String.fromCharCode(vm.mem.getUint8(a[1] + i));
        const r = this.#write(p, a[0], s);
        if (r !== BLOCK) log(String(a[0]), JSON.stringify(s));
        return r;
      }
      case "perror": {
        const s = `${a[0] ? `${S(0)}: ` : ""}${words[p.errno]}\n`;
        if (this.#write(p, 2, s) !== BLOCK) this.#log(p, "write", "2", JSON.stringify(s));
        return 0;
      }
      case "fgets": {
        // Reads ahead, as the C library does.
        for (;;) {
          const nl = vm.inbuf.indexOf("\n");
          const most = a[1] - 1;
          if (nl >= 0 || vm.inbuf.length >= most) {
            const s = vm.inbuf.slice(0, Math.min(nl < 0 ? most : nl + 1, most));
            vm.inbuf = vm.inbuf.slice(s.length);
            this.#poke(vm, a[0], `${s}\0`);
            return a[0];
          }
          const got = this.#read(p, a[2], 4096);
          if (got === BLOCK) return BLOCK;
          this.#log(p, "read", String(a[2]), typeof got === "string" ? JSON.stringify(got) : "-1");
          if (got === "" || typeof got === "number") {
            if (!vm.inbuf) return 0;
            this.#poke(vm, a[0], `${vm.inbuf}\0`);
            vm.inbuf = "";
            return a[0];
          }
          vm.inbuf += got;
        }
      }
      case "strtok": {
        const sep = S(1);
        let at = a[0] || vm.tok;
        if (!at) return 0;
        const rest = this.#str(vm, at);
        let i = 0;
        while (i < rest.length && sep.includes(rest[i])) i++;
        if (i === rest.length) {
          vm.tok = 0;
          return 0;
        }
        let j = i;
        while (j < rest.length && !sep.includes(rest[j])) j++;
        vm.tok = j < rest.length ? at + j + 1 : 0;
        vm.mem.setUint8(at + j, 0);
        at += i;
        return at;
      }
      case "strchr": {
        const s = `${S(0)}\0`;
        const i = s.indexOf(String.fromCharCode(a[1] & 255));
        return i < 0 ? 0 : a[0] + i;
      }
      case "strcmp":
      case "strncmp": {
        const [x, y] = name === "strncmp" ? [S(0).slice(0, a[2]), S(1).slice(0, a[2])] : [S(0), S(1)];
        return x < y ? -1 : x > y ? 1 : 0;
      }
      case "strlen":
        return S(0).length;
      case "strcspn": {
        const [s, stop] = [S(0), S(1)];
        let i = 0;
        while (i < s.length && !stop.includes(s[i])) i++;
        return i;
      }
      case "strcpy":
        this.#poke(vm, a[0], `${S(1)}\0`);
        return a[0];
    }
    throw new Fault();
  }

  /** Runs one process until it can't go on. True if it did anything. */
  #run(p: Proc): boolean {
    let did = false;
    try {
      while (p.state === "run" && !this.halted) {
        if (++this.steps > MOST_STEPS) {
          this.#halt("Stopped after 400,000 steps. The program may contain an endless loop.");
          return true;
        }
        if (p.vm ? !this.#step(p, p.vm) : !this.#ask(p)) return did;
        did = true;
      }
    } catch (e) {
      if (!(e instanceof Fault)) throw e;
      const line = p.vm!.prog.code[p.vm!.pc][2];
      this.#log(p, "fault");
      this.#write(p, 2, `Segmentation fault, line ${line}\n`);
      this.#die(p, 139);
      did = true;
    }
    return did;
  }

  #ask(p: Proc): boolean {
    this.steps += 20;
    const body = p.body!;
    if (!p.ask) {
      const first = body.next();
      if (first.done) return this.#die(p, first.value), true;
      p.ask = first.value;
      return true;
    }
    const [name, a, b] = p.ask;
    let r: string | number | typeof BLOCK;
    if (name === "read") r = this.#read(p, a as number, 4096);
    else if (name === "write") r = this.#write(p, a as number, b as string);
    else if (name === "open") r = this.#open(p, a as string, 0, false, false, false);
    else if (name === "close") r = this.#close(p, a as number);
    else if (p.wake < 0) {
      p.wake = this.clock + (a as number);
      r = BLOCK;
    } else r = this.clock >= p.wake ? 0 : BLOCK;
    if (r === BLOCK) {
      p.waits = name;
      return p.state !== "run";
    }
    this.#log(p, name, String(a), typeof r === "string" ? JSON.stringify(r) : String(r));
    const next = body.next(r);
    if (next.done) this.#die(p, next.value);
    else p.ask = next.value;
    return true;
  }

  #step(p: Proc, vm: Vm): boolean {
    const [op, arg, line] = vm.prog.code[vm.pc];
    const s = vm.stack;
    if (!p.ran) p.lines.add(line);
    const n = arg as number;
    const at = (a: number, len: number): number => {
      if (a < 16 || a + len > MEM) throw new Fault();
      return a;
    };
    vm.pc++;
    switch (op) {
      case "push": s.push(n); break;
      case "local": s.push(vm.bp + n); break;
      case "pop": s.pop(); break;
      case "dup": s.push(s.at(-1)!); break;
      case "load": s.push(vm.mem.getInt32(at(s.pop()!, 4), true)); break;
      case "loadc": s.push(vm.mem.getInt8(at(s.pop()!, 1))); break;
      case "store": { const v = s.pop()!; vm.mem.setInt32(at(s.pop()!, 4), v, true); s.push(v); break; }
      case "storec": { const v = (s.pop()! << 24) >> 24; vm.mem.setInt8(at(s.pop()!, 1), v); s.push(v); break; }
      case "post": { const a = at(s.pop()!, 4); const v = vm.mem.getInt32(a, true); vm.mem.setInt32(a, v + n, true); s.push(v); break; }
      case "postc": { const a = at(s.pop()!, 1); const v = vm.mem.getInt8(a); vm.mem.setInt8(a, v + n); s.push(v); break; }
      case "scale": s.push(Math.imul(s.pop()!, n)); break;
      case "neg": s.push(-s.pop()! | 0); break;
      case "!": s.push(s.pop()! ? 0 : 1); break;
      case "~": s.push(~s.pop()!); break;
      case "bool": s.push(s.pop()! ? 1 : 0); break;
      case "jmp": vm.pc = n; break;
      case "jz": if (!s.pop()) vm.pc = n; break;
      case "jnz": if (s.pop()) vm.pc = n; break;
      case "call": {
        const [to, args, frame] = (arg as string).split(" ").map(Number);
        if (vm.sp + frame > MEM) throw new Fault();
        vm.frames.push([vm.pc, vm.bp]);
        vm.bp = vm.sp;
        vm.sp += frame;
        for (let i = args - 1; i >= 0; i--) vm.mem.setInt32(vm.bp + 4 * i, s.pop()!, true);
        vm.pc = to;
        break;
      }
      case "ret": {
        const f = vm.frames.pop();
        if (!f) {
          this.#log(p, "exit");
          this.#die(p, s.pop()! & 255);
          break;
        }
        vm.sp = vm.bp;
        [vm.pc, vm.bp] = f;
        break;
      }
      case "sys": {
        this.steps += 5;
        vm.pc--;
        const args = s.at(-1)!;
        const r = this.#sys(p, vm, arg as string, s.slice(-1 - args, -1));
        if (r === BLOCK) {
          p.waits = arg === "fgets" ? "read" : (arg as string);
          // Another program now, or gone: either way it did something.
          return p.vm !== vm || p.state !== "run";
        }
        s.length -= args + 1;
        s.push(r);
        vm.pc++;
        break;
      }
      default: {
        const b = s.pop()!;
        const a = s.pop()!;
        s.push(math(op, a, b));
      }
    }
    return true;
  }

  // ---- Time

  /** Runs everything until nothing can move without a key being pressed. */
  #settle(): Report {
    const r: Report = { prompt: null, running: [], stuck: "" };
    const start = this.clock;
    // Who was still going when the prompt came back, and for how long.
    let at: Proc[] = [];
    const late = (): Report => {
      r.running = at.filter((p) => p.end > start + r.prompt!).map((p) => p.name);
      return r;
    };
    const idle = (): boolean => this.shell.state === "run" && this.shell.waits === "read" && this.#typed === null;
    for (;;) {
      let moved = false;
      for (const p of [...this.procs]) if (p.state === "run" && this.#run(p)) moved = true;
      if (this.halted) return r;
      this.procs = this.procs.filter((p) => p.state !== "gone" || p.calls.length);
      if (r.prompt === null && idle()) {
        r.prompt = this.clock - start;
        at = this.#others();
      }
      if (moved) continue;
      const asleep = this.procs.filter((p) => p.state === "run" && p.wake > this.clock);
      if (asleep.length) {
        this.clock = Math.min(...asleep.map((p) => p.wake));
        continue;
      }
      const left = this.#others();
      if (left.length) {
        r.stuck = [...(idle() ? [] : [this.shell]), ...left].map((p) => `${p.name} in ${p.waits}`).join(", ");
        for (const p of left) this.#die(p, 130);
        if (!idle()) continue;
      }
      return late();
    }
  }

  #others(): Proc[] {
    return this.procs.filter((p) => p !== this.shell && p.state === "run");
  }

  /** Types a line at the terminal. The calls and lines kept are this line's. */
  type(line: string): Report {
    if (this.halted || this.shell.state !== "run") return { prompt: null, running: [], stuck: "" };
    this.procs = this.procs.filter((p) => p.state === "run" || p.state === "zombie");
    for (const p of this.procs) {
      p.calls = [];
      p.lines = new Set();
    }
    this.steps = 0;
    this.#eof = false;
    this.#typed = `${line}\n`;
    this.screen += `${line}\n`;
    this.shell.waits = "";
    return this.#settle();
  }

  /** For ls: names in a directory, or null if it isn't one. */
  list(path: string, cwd: Node & { kind: "dir" }): string[] | "file" | null {
    const n = this.#find(path, cwd);
    return !n ? null : n.kind === "dir" ? [...n.at.keys()].sort() : "file";
  }
}

export function math(op: string, a: number, b: number): number {
  switch (op) {
    case "+": return (a + b) | 0;
    case "-": return (a - b) | 0;
    case "*": return Math.imul(a, b);
    case "/": case "%":
      if (!b) throw new Fault();
      return op === "/" ? (a / b) | 0 : a % b | 0;
    case "&": return a & b;
    case "|": return a | b;
    case "^": return a ^ b;
    case "<<": return a << b;
    case ">>": return a >> b;
    case "==": return +(a === b);
    case "!=": return +(a !== b);
    case "<": return +(a < b);
    case ">": return +(a > b);
    case "<=": return +(a <= b);
    case ">=": return +(a >= b);
  }
  throw new Error(op);
}

// ---- The programs. Messages are those of GNU coreutils, which the tests compare with.

type Prog = (args: string[], u: Unix, p: Proc) => Body;

function* all(fd: number): Generator<Ask, string | number, number | string> {
  let s = "";
  for (;;) {
    const got = yield ["read", fd];
    if (typeof got === "number") return got;
    if (!got) return s;
    s += got;
    if (s.length > 20_000) return s;
  }
}

function* put(fd: number, s: string): Generator<Ask, void, number | string> {
  if (s) yield ["write", fd, s];
}

/** Output, and what a program says when descriptor 1 can't take it. */
function* say(name: string, s: string): Generator<Ask, void, number | string> {
  if (s && (yield ["write", 1, s]) === -1) yield* put(2, `${name}: write error: Bad file descriptor\n`);
}

const quote = (f: string): string => (/^[\w./+-]+$/.test(f) ? f : `'${f}'`);

/** The text of the files named, or of descriptor 0 when none is. */
function* inputs(p: Proc, name: string, files: string[]): Generator<Ask, { file: string; text: string }[], number | string> {
  const out: { file: string; text: string }[] = [];
  for (const f of files.length ? files : [""]) {
    const fd = f ? ((yield ["open", f]) as number) : 0;
    if (fd < 0) {
      const said = name === "sort" ? `cannot read: ${quote(f)}` : name === "head" ? `cannot open '${f}' for reading` : quote(f);
      yield* put(2, `${name}: ${said}: No such file or directory\n`);
      continue;
    }
    const text = yield* all(fd);
    if (typeof text === "number") {
      const why = words[p.errno];
      yield* put(2, `${name}: ${f || "-"}: ${why}\n${!f && name === "cat" ? `cat: closing standard input: ${why}\n` : ""}`);
    }
    else out.push({ file: f, text });
    if (f) yield ["close", fd];
  }
  return out;
}

const split = (args: string[]): [string, string[]] => [args.filter((a) => /^-./.test(a)).map((a) => a.slice(1)).join(""), args.filter((a) => !/^-./.test(a))];
const lines = (s: string): string[] => (s ? s.replace(/\n$/, "").split("\n") : []);

export const PROGRAMS: Record<string, Prog> = {
  *ls(args, u, p) {
    const [, names] = split(args);
    let bad = 0;
    const files: string[] = [];
    const dirs: string[] = [];
    for (const f of names.length ? names : ["."]) {
      const l = u.list(f, p.cwd);
      if (l === null) {
        yield* put(2, `ls: cannot access '${f}': No such file or directory\n`);
        bad = 2;
      } else if (l === "file") files.push(`${f}\n`);
      else dirs.push((names.length > 1 ? `${f}:\n` : "") + l.filter((x) => x[0] !== ".").map((x) => `${x}\n`).join(""));
    }
    yield* say("ls", files.join("") + (files.length && dirs.length ? "\n" : "") + dirs.join("\n"));
    return bad;
  },
  *cat(args, _, p) {
    for (const i of yield* inputs(p, "cat", args)) yield* say("cat", i.text);
    return 0;
  },
  *wc(args, _, p) {
    const [flags, files] = split(args);
    const got = yield* inputs(p, "wc", files);
    const count = (t: string): string =>
      [t.split("\n").length - 1, t.split(/\s+/).filter(Boolean).length, t.length].filter((_, i) => !flags || flags.includes("lwc"[i])).join(" ");
    for (const i of got) yield* say("wc", `${count(i.text)}${i.file ? ` ${i.file}` : ""}\n`);
    return 0;
  },
  *sort(args, _, p) {
    const [flags, files] = split(args);
    const l = (yield* inputs(p, "sort", files)).flatMap((i) => lines(i.text)).sort();
    if (flags.includes("r")) l.reverse();
    yield* say("sort", l.map((x) => `${x}\n`).join(""));
    return 0;
  },
  *head(args, _, p) {
    const n = args[0] === "-n" ? args.splice(0, 2)[1] : (/^-n?(\d+)$/.exec(args[0] ?? "") ? args.shift()!.replace(/\D/g, "") : "10");
    for (const i of yield* inputs(p, "head", args)) yield* say("head", lines(i.text).slice(0, Number(n) || 0).map((x) => `${x}\n`).join(""));
    return 0;
  },
  *tr(args) {
    const range = (s = ""): string => s.replace(/(.)-(.)/g, (_, a: string, b: string) => {
      let o = "";
      for (let c = a.charCodeAt(0); c <= b.charCodeAt(0); c++) o += String.fromCharCode(c);
      return o;
    });
    const [from, to] = [range(args[0]), range(args[1])];
    const text = yield* all(0);
    if (typeof text === "string") yield* say("tr", [...text].map((c) => (from.includes(c) && to ? to[Math.min(from.indexOf(c), to.length - 1)] : c)).join(""));
    return 0;
  },
  *echo(args) {
    yield* say("echo", `${args.join(" ")}\n`);
    return 0;
  },
  *pwd(_, u, p) {
    yield* say("pwd", `${u.path(p.cwd)}\n`);
    return 0;
  },
  *sleep(args) {
    const bad = args.find((a) => !/^\d*\.?\d+$/.test(a));
    if (bad !== undefined || !args.length) {
      yield* put(2, `${bad === undefined ? "sleep: missing operand" : `sleep: invalid time interval '${bad}'`}\nTry 'sleep --help' for more information.\n`);
      return 1;
    }
    yield ["sleep", Math.min(args.reduce((n, a) => n + Number(a), 0), 86400)];
    return 0;
  },
  *true() {
    return 0;
  },
};
