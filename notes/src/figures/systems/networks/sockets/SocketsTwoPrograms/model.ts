// Two programs, the two kernels under them, and the segments between. One
// action runs a program's next line or kills it, and the network then gets
// time to finish. twoprograms.py makes the same moves with real processes on
// Linux, and the test compares every step.

export type Side = "client" | "server";
/** c, s: run that program's next line. C, S: kill that program. */
export type Act = "c" | "s" | "C" | "S";

export const LINES: Record<Side, string[]> = {
  client: ["c = socket.socket()", "c.connect(addr)", 'c.send(b"hello ")', 'c.send(b"world")', "c.recv(1024)", "c.close()"],
  server: ["l = socket.socket()", "l.bind(addr)", "l.listen()", "s, _ = l.accept()", "s.recv(1024)", 's.send(b"hi")', "s.close()"],
};
/** The names of the calls, as the sentence under the figure uses them. */
export const callOf = (line: string): string => /(\w+)\([^()]*\)$/.exec(line)![1];

export interface End {
  /** As /proc/net/tcp shows it; "" once the kernel has let go of the socket. */
  tcp: "" | "ESTABLISHED" | "FIN_WAIT2" | "CLOSE_WAIT" | "TIME_WAIT" | "CLOSE";
  unread: string;
  fin: boolean;
  err: "" | "ECONNRESET" | "EPIPE";
  /** The program still holds a descriptor for it, or it waits in the accept queue. */
  held: boolean;
}
export interface Program {
  pc: number;
  status: "ready" | "blocked" | "ended" | "killed";
  /** What each line that has returned gave back. */
  results: string[];
}
export interface Segment {
  from: Side;
  kind: "SYN" | "SYN+ACK" | "ACK" | "data" | "FIN" | "RST";
  data?: string;
}
export interface State {
  client: Program;
  server: Program;
  listening: boolean;
  /** Connections waiting for accept. */
  queue: number;
  ends: Record<Side, End | null>;
  /** The segments the last action caused. */
  wire: Segment[];
}

const other = (s: Side): Side => (s === "client" ? "server" : "client");
export const sideOf = (a: Act): Side => (a.toLowerCase() === "c" ? "client" : "server");

export const start = (): State => ({
  client: { pc: 0, status: "ready", results: [] },
  server: { pc: 0, status: "ready", results: [] },
  listening: false,
  queue: 0,
  ends: { client: null, server: null },
  wire: [],
});

export function can(s: State, a: Act): boolean {
  const p = s[sideOf(a)];
  return p.status === "ready" || (p.status === "blocked" && a === a.toUpperCase());
}

export function step(before: State, a: Act): State {
  const s: State = structuredClone(before);
  s.wire = [];
  if (!can(s, a)) return s;
  const side = sideOf(a);
  if (a === a.toUpperCase()) {
    s[side].status = "killed";
    letGo(s, side);
  } else run(s, side);
  // A call that was waiting returns as soon as its kernel has an answer.
  for (const w of ["client", "server"] as const) if (s[w].status === "blocked") run(s, w);
  return s;
}

export const play = (acts: string): State => [...acts].reduce((s, a) => step(s, a as Act), start());

const put = (s: State, from: Side, kind: Segment["kind"], data?: string) => s.wire.push(data === undefined ? { from, kind } : { from, kind, data });

/** Runs the line at the program counter, or leaves the program waiting in it. */
function run(s: State, side: Side): void {
  const p = s[side];
  const result = call(s, side, LINES[side][p.pc]);
  if (result === null) {
    p.status = "blocked";
    return;
  }
  p.results.push(result);
  p.pc++;
  p.status = "ready";
  if (/Error$/.test(result) || p.pc === LINES[side].length) {
    p.status = "ended";
    letGo(s, side);
  }
}

/** What the call returns, or null while it has to wait. */
function call(s: State, side: Side, line: string): string | null {
  const end = s.ends[side];
  switch (callOf(line)) {
    case "listen":
      s.listening = true;
      return "";
    case "connect":
      put(s, "client", "SYN");
      if (!s.listening) {
        put(s, "server", "RST");
        return "ConnectionRefusedError";
      }
      put(s, "server", "SYN+ACK");
      put(s, "client", "ACK");
      for (const e of ["client", "server"] as const) s.ends[e] = { tcp: "ESTABLISHED", unread: "", fin: false, err: "", held: true };
      s.queue = 1;
      return "";
    case "accept":
      if (!s.queue) return null;
      s.queue = 0;
      return "a socket";
    case "send":
      return send(s, side, /"(.*)"/.exec(line)![1]);
    case "recv":
      return recv(end!);
    case "close":
      close(s, side);
      return "";
    default:
      return "";
  }
}

function send(s: State, side: Side, data: string): string {
  const end = s.ends[side]!;
  const peer = s.ends[other(side)]!;
  if (end.err) return raise(end);
  if (end.tcp === "CLOSE") return "BrokenPipeError";
  put(s, side, "data", data);
  if (peer.held && peer.tcp !== "CLOSE") {
    peer.unread += data;
    put(s, other(side), "ACK");
  } else {
    // Nobody can ever read this, so that kernel answers with a reset.
    put(s, other(side), "RST");
    peer.tcp = "";
    reset(end);
  }
  return String(data.length);
}

function recv(end: End): string | null {
  if (end.unread) {
    const got = end.unread;
    end.unread = "";
    return `b"${got}"`;
  }
  if (end.fin) return 'b""';
  if (end.err) return raise(end);
  return null;
}

function raise(end: End): string {
  const name = end.err === "EPIPE" ? "BrokenPipeError" : "ConnectionResetError";
  end.err = "";
  return name;
}

function reset(end: End): void {
  if (!end.held) {
    end.tcp = "";
    return;
  }
  end.err = end.tcp === "CLOSE_WAIT" ? "EPIPE" : "ECONNRESET";
  end.tcp = "CLOSE";
}

/** close() on the connected socket, by the program or by the kernel for it. */
function close(s: State, side: Side): void {
  const end = s.ends[side];
  const peer = s.ends[other(side)];
  if (!end || !peer || !end.held) return;
  end.held = false;
  const { tcp, unread } = end;
  end.unread = "";
  if (tcp === "CLOSE") end.tcp = "";
  else if (unread) {
    put(s, side, "RST");
    end.tcp = "";
    reset(peer);
  } else {
    put(s, side, "FIN");
    put(s, other(side), "ACK");
    if (tcp === "CLOSE_WAIT") {
      end.tcp = "";
      peer.tcp = "TIME_WAIT";
    } else {
      end.tcp = "FIN_WAIT2";
      peer.tcp = "CLOSE_WAIT";
      peer.fin = true;
    }
  }
}

/** A program that ends, however it ends, has its descriptors closed for it. */
function letGo(s: State, side: Side): void {
  if (side === "server") {
    s.listening = false;
    if (s.queue) {
      // accept never took this connection, so nobody can close it politely.
      s.queue = 0;
      put(s, "server", "RST");
      Object.assign(s.ends.server!, { tcp: "", held: false, unread: "" });
      reset(s.ends.client!);
      return;
    }
  }
  close(s, side);
}
