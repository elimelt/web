// Markup for the two programs over their two kernels. The page builds it once
// for the opening order; client.ts builds it again after every move.

import { esc } from "#lib/format.ts";
import { LINES, callOf, can, sideOf, start, step, type Act, type Segment, type Side, type State } from "./model.ts";

/** The server listens, the client has connected and sent, nobody has accepted. */
export const OPENING = "sssccc";

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const other = (s: Side): Side => (s === "client" ? "server" : "client");
const bytes = (s: string) => `<span class="s2-bytes">${esc(s).replace(/ /g, "\u00a0")}</span>`;
const isError = (r: string) => r.endsWith("Error");

interface View {
  now: State;
  before: State;
  /** For each program, when each of its lines ran: 1 for the first of all. */
  order: Record<Side, number[]>;
}

export function view(acts: string): View {
  let now = start();
  let before = now;
  const order: View["order"] = { client: [], server: [] };
  [...acts].forEach((a, i) => {
    before = now;
    if (a === a.toLowerCase()) order[sideOf(a as Act)].push(i + 1);
    now = step(now, a as Act);
  });
  return { now, before, order };
}

const waiting = (s: State, side: Side) => callOf(LINES[side][s[side].pc]);

function status(s: State, side: Side): string {
  const p = s[side];
  if (p.status === "blocked") return `waiting in ${waiting(s, side)}`;
  if (p.status === "ready") return p.pc ? "running" : "not started";
  return p.status;
}

function program(v: View, side: Side): string {
  const p = v.now[side];
  const rows = LINES[side].map((line, i) => {
    const here = i === p.pc && (p.status === "ready" || p.status === "blocked");
    const n = v.order[side][i];
    const r = p.results[i];
    const got = i === p.pc && p.status === "blocked" ? `<em class="s2-wait">waits</em>` : !r ? "" : r.startsWith("b") ? `→ b"${r === 'b""' ? "" : bytes(r.slice(2, -1))}"` : `→ ${isError(r) ? `<em class="s2-bad">${r}</em>` : r}`;
    return `<li class="${here ? "s2-here" : n ? "s2-ran" : ""}"${here ? ' aria-current="step"' : ""}><b>${here && p.status === "ready" ? "▸" : (n ?? "")}</b><code>${esc(line)}</code><span>${got}</span></li>`;
  });
  return `<ol>${rows.join("")}</ol>`;
}

/** What each state means, for a reader who doesn't know the kernel's names. */
const MEANS = {
  ESTABLISHED: "open",
  CLOSE_WAIT: "the other side has closed",
  FIN_WAIT2: "this side has closed",
  TIME_WAIT: "over, kept for 60 s",
  CLOSE: `<em class="s2-bad">reset</em>`,
  "": "closed",
};
/** The bytes sent to this side that no program there read or can still read. */
export function lost(s: State, side: Side): string {
  const got = s[side].results.filter((r) => r.startsWith("b")).join("").replace(/b"|"/g, "").length;
  const sent = s[other(side)].results.map((r, i) => (/^\d+$/.test(r) ? /"(.*)"/.exec(LINES[other(side)][i])![1] : "")).join("");
  return sent.slice(got + (s.ends[side]?.unread.length ?? 0));
}

function kernel(s: State, side: Side): string {
  const end = s.ends[side];
  const name = end?.tcp && end.tcp !== "CLOSE" ? ` <small>${end.tcp}</small>` : "";
  const gone = lost(s, side);
  const rows = [
    `<dt>Connection</dt><dd>${end ? MEANS[end.tcp] + name : "none"}</dd>`,
    gone ? `<dt>Discarded</dt><dd class="s2-lost">${bytes(gone)}</dd>` : `<dt>Unread</dt><dd>${end?.unread ? bytes(end.unread) : "nothing"}</dd>`,
  ];
  if (side === "server") {
    const over = s.server.status === "ended" || s.server.status === "killed";
    rows.push(`<dt>Port 5432</dt><dd>${s.listening ? (s.queue ? "1 waiting for accept" : "listening") : over ? "closed with the server" : "not listening yet"}</dd>`);
  }
  return `<div class="s2-kernel s2-${side}"><p>${cap(side)}’s kernel</p><dl>${rows.map((r) => `<div>${r}</div>`).join("")}</dl></div>`;
}

const label = (w: Segment) => (w.kind === "data" ? bytes(w.data!) : w.kind);
const wire = (s: State) =>
  s.wire.length ? `<ol class="s2-wire" aria-label="Segments sent">${s.wire.map((w) => `<li class="s2-from-${w.from}${w.kind === "RST" ? " s2-rst" : ""}"><span class="s2-sr">${w.from} sends </span>${label(w)}</li>`).join("")}</ol>` : `<p class="s2-wire s2-quiet">nothing sent</p>`;

/** How it all went, once both programs have come to their ends without an error. */
export function outcome(s: State): string {
  if (s.client.status !== "ended" || s.server.status !== "ended" || [...s.client.results, ...s.server.results].some(isError)) return "";
  const gone = lost(s, "server");
  return ` <b>${gone ? `Both programs have finished and every call succeeded, but the server never read ${bytes(gone)}.` : "Both programs have finished, and the server has read all that the client sent."}</b>`;
}

/** One or two sentences on the last move, and why it went that way. */
export function readout(v: View, act: string): string {
  if (!act) return "Neither program has started. Run a line of either one.";
  const { now, before } = v;
  const side = sideOf(act as Act);
  const peer = other(side);
  const rst = now.wire.some((w) => w.kind === "RST");
  const fin = now.wire.some((w) => w.kind === "FIN");
  // The other program, if this move let its waiting call return.
  const woke = before[peer].status === "blocked" && now[peer].status !== "blocked" ? now[peer].results[before[peer].pc] : null;
  const wokeCall = woke === null ? "" : waiting(before, peer);
  const wokeText = woke === null ? "" : wokeCall === "accept" ? " The server’s <code>accept</code> had been waiting for it, and returns." : woke === 'b""' ? ` The ${peer}’s <code>recv</code> returns no bytes, which marks the end of the stream.` : isError(woke) ? ` The ${peer}’s <code>recv</code> fails.` : ` The ${peer}’s <code>recv</code> had been waiting for them, and returns.`;

  if (act === act.toUpperCase()) {
    if (before.queue && side === "server") return `No program can accept the connection now, so the kernel resets it.${before.client.status === "killed" ? "" : wokeText || " The client’s next <code>send</code> or <code>recv</code> fails."}`;
    if (rst) return `The kernel closes the ${side}’s connection. Bytes were still unread, so it sends a reset.${wokeText}`;
    if (fin) return `The kernel closes the ${side}’s connection, with the same FIN that <code>close</code> would send.${wokeText}`;
    return `The ${side} has ended. It held no open connection, so nothing is sent.`;
  }
  const line = LINES[side][before[side].pc];
  const name = callOf(line);
  const call = `<code>${name}</code>`;
  const r = now[side].results[before[side].pc];
  if (r === undefined) return name === "accept" ? `No client has connected, so ${call} waits.` : `Nothing has arrived, so ${call} waits.`;
  const dead = " The program doesn’t catch that, and ends.";
  switch (name) {
    case "socket":
      return `${call} creates a descriptor. It has no address and no peer yet.`;
    case "bind":
      return `The port now belongs to this socket, but connections are refused until <code>listen</code>.`;
    case "listen":
      return `The kernel now completes handshakes without the program.`;
    case "connect":
      if (isError(r)) return `No socket listens on that port, so the server’s kernel refuses.${dead}`;
      return woke === null ? `The server’s kernel completed the handshake by itself and put the connection in the queue.` : `The two kernels completed the handshake.${wokeText}`;
    case "accept":
      return `${call} took the connection out of the queue. Nothing was sent, so the client isn’t notified.${before.client.status === "killed" ? " It has already been killed." : ""}`;
    case "send": {
      if (isError(r)) return `The connection was reset, so ${call} fails.${dead}`;
      if (rst) return `${call} returned ${r}, but the other side has closed. Its kernel discarded the bytes and answered with a reset.`;
      if (woke !== null) return `${call} returned ${r}.${wokeText}`;
      const program = side === "server" ? "the client hasn’t called <code>recv</code> yet" : now.queue ? "no program there has accepted the connection" : "the server hasn’t read them yet";
      return `${call} returned ${r} once the ${side}’s own kernel had the bytes. By now they have reached the ${peer}’s kernel, and ${program}.`;
    }
    case "recv":
      if (isError(r)) return `The connection was reset and nothing is left to read, so ${call} fails.${dead}`;
      if (r === 'b""') return `${call} returned no bytes: the other side has finished sending.`;
      return `${call} took what had arrived${r === 'b"hello world"' ? ", the bytes of two sends" : ""}. Nothing was sent.${now.ends[side]?.tcp === "CLOSE" ? " Bytes that came before a reset can still be read." : ""}`;
    default:
      if (rst) return `${bytes(before.ends[side]!.unread)} was still unread. The kernel discarded it and sent a reset in place of a FIN.${wokeText}`;
      if (fin) return `${call} returns at once, and the kernel sends the FIN by itself.${wokeText}`;
      return `The connection had been reset already, so ${call} sends nothing.`;
  }
}

/** The part that a move redraws. */
export function body(acts: string): string {
  const v = view(acts);
  const { now } = v;
  const side = (s: Side) => {
    const [run, kill] = s === "client" ? (["c", "C"] as const) : (["s", "S"] as const);
    const off = (a: Act) => (can(now, a) ? "" : ' aria-disabled="true"');
    return `<div class="s2-program s2-${s}"><p class="s2-name"><b>${cap(s)}</b> <span>${status(now, s)}</span></p>
<p class="s2-moves"><button type="button" value="${run}"${off(run)}>Run next line</button><button type="button" value="${kill}"${off(kill)} aria-label="Kill the ${s}">Kill</button></p>
${program(v, s)}</div>`;
  };
  return `${side("client")}${side("server")}
<div class="s2-kernels">${kernel(now, "client")}${wire(now)}${kernel(now, "server")}</div>
<p class="s2-readout" aria-live="polite">${readout(v, acts.at(-1) ?? "")}${outcome(now)}</p>
<p class="s2-moves s2-again"><button type="button" value="undo"${acts ? "" : ' aria-disabled="true"'}>Undo</button><button type="button" value="clear"${acts ? "" : ' aria-disabled="true"'}>Start over</button></p>`;
}

export const render = (): string => body(OPENING);
