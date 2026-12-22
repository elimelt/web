// UNIX descriptor semantics, free of the DOM: per-process descriptor tables
// whose slots point into one global table of open file descriptions (xv6's
// struct file, Linux's struct file), each with a reference count and a file
// offset, which in turn point at files. open takes a new description and the
// lowest free slot; dup takes the lowest free slot for the same description;
// fork copies every slot, so parent and child share descriptions; close and
// exit drop references, and a description with none left is freed. A write
// advances the description's offset and can extend the file; lseek sets the
// offset.

export const TERMINAL = "terminal";

export interface Desc {
  id: number;
  path: string;
  ref: number;
  off: number;
}

export interface Proc {
  id: number;
  /** Slot index → description id, or null when free. */
  fds: (number | null)[];
}

export interface State {
  procs: Proc[];
  descs: Desc[];
  sizes: Record<string, number>;
  nextDesc: number;
  nextProc: number;
  /** Size of each descriptor table (xv6's NOFILE is 16). */
  limit: number;
}

export type Out = number | "child" | "EBADF" | "EMFILE";

export type Call =
  | { op: "open"; path: string }
  | { op: "dup"; fd: number }
  | { op: "close"; fd: number }
  | { op: "write"; fd: number; n: number }
  | { op: "lseek"; fd: number; off: number }
  | { op: "fork" }
  | { op: "exit" };

/** A process started from a shell: slots 0, 1 and 2 share one description of the terminal. */
export function initial(files: string[], limit = 8): State {
  return {
    procs: [{ id: 1, fds: [0, 0, 0] }],
    descs: [{ id: 0, path: TERMINAL, ref: 3, off: 0 }],
    sizes: Object.fromEntries(files.map((f) => [f, 0])),
    nextDesc: 1,
    nextProc: 2,
    limit,
  };
}

const clone = (s: State): State => ({
  ...s,
  procs: s.procs.map((p) => ({ ...p, fds: [...p.fds] })),
  descs: s.descs.map((d) => ({ ...d })),
  sizes: { ...s.sizes },
});

const lowestFree = (p: Proc, limit: number): number | null => {
  for (let i = 0; i < limit; i++) if (p.fds[i] === undefined || p.fds[i] === null) return i;
  return null;
};

export const descOf = (s: State, id: number): Desc => s.descs.find((d) => d.id === id)!;

function release(s: State, id: number): void {
  const d = descOf(s, id);
  d.ref -= 1;
  if (d.ref === 0) s.descs = s.descs.filter((x) => x !== d);
}

const trim = (p: Proc) => {
  while (p.fds.length && p.fds[p.fds.length - 1] == null) p.fds.pop();
};

/** Applies one system call in process pid; returns the new state and the call's result. */
export function apply(state: State, pid: number, call: Call): { state: State; out: Out; desc?: number } {
  const s = clone(state);
  const p = s.procs.find((x) => x.id === pid);
  if (!p) throw new Error(`no process ${pid}`);
  const open = (fd: number) => (fd >= 0 && fd < p.fds.length && p.fds[fd] != null ? (p.fds[fd] as number) : null);
  switch (call.op) {
    case "open": {
      const fd = lowestFree(p, s.limit);
      if (fd === null) return { state, out: "EMFILE" };
      const d: Desc = { id: s.nextDesc++, path: call.path, ref: 1, off: 0 };
      s.descs.push(d);
      p.fds[fd] = d.id;
      for (let i = 0; i < fd; i++) if (p.fds[i] === undefined) p.fds[i] = null;
      return { state: s, out: fd, desc: d.id };
    }
    case "dup": {
      const id = open(call.fd);
      if (id === null) return { state, out: "EBADF" };
      const fd = lowestFree(p, s.limit);
      if (fd === null) return { state, out: "EMFILE" };
      p.fds[fd] = id;
      descOf(s, id).ref += 1;
      return { state: s, out: fd, desc: id };
    }
    case "close": {
      const id = open(call.fd);
      if (id === null) return { state, out: "EBADF" };
      p.fds[call.fd] = null;
      trim(p);
      release(s, id);
      return { state: s, out: 0, desc: id };
    }
    case "write": {
      const id = open(call.fd);
      if (id === null) return { state, out: "EBADF" };
      const d = descOf(s, id);
      if (d.path !== TERMINAL) {
        d.off += call.n;
        s.sizes[d.path] = Math.max(s.sizes[d.path] ?? 0, d.off);
      }
      return { state: s, out: call.n, desc: id };
    }
    case "lseek": {
      const id = open(call.fd);
      if (id === null) return { state, out: "EBADF" };
      descOf(s, id).off = call.off;
      return { state: s, out: call.off, desc: id };
    }
    case "fork": {
      const child: Proc = { id: s.nextProc++, fds: [...p.fds] };
      for (const id of child.fds) if (id != null) descOf(s, id).ref += 1;
      s.procs.push(child);
      return { state: s, out: "child" };
    }
    case "exit": {
      for (const id of p.fds) if (id != null) release(s, id);
      s.procs = s.procs.filter((x) => x !== p);
      return { state: s, out: 0 };
    }
  }
}

/** Every slot, in every process, that points at a description. */
export function holders(s: State, id: number): { pid: number; fd: number }[] {
  const out: { pid: number; fd: number }[] = [];
  for (const p of s.procs) p.fds.forEach((d, fd) => d === id && out.push({ pid: p.id, fd }));
  return out;
}

/** The figure's opening state: a.txt already open as descriptor 3. */
export const FILES = ["a.txt", "b.txt"];
export function opening(): State {
  return apply(initial(FILES), 1, { op: "open", path: "a.txt" }).state;
}
