// Markup for the socket timeline. A chart of socket states against time (one
// row per socket, plus the listener's accept queue), a cursor at the current
// event, the event's narration and a readout of the states at that moment.
// The build renders event 0; the client redraws the same parts.

import { esc } from "../../shared/format";
import {
  acks,
  BACKLOGS,
  dropsBy,
  queueAt,
  replay,
  SCENARIOS,
  scenarioKey,
  sockKey,
  stateAt,
  type Event,
  type Interval,
  type Replay,
} from "./model";

export interface Props {
  preset?: unknown;
  backlog?: unknown;
}

export type Preset = "lifecycle" | "overflow";

export interface State {
  preset: Preset;
  backlog: number;
  run: Replay;
  step: number;
}

export const W = 640;
export const W_NARROW = 400;
/** Redraw with the narrow coordinate system below this figure width, in px. */
export const NARROW_PX = 520;

const asPreset = (p: unknown): Preset => (p === "overflow" ? "overflow" : "lifecycle");

export function initialState(props: Props = {}): State {
  const preset = asPreset(props.preset);
  const b = Number(props.backlog);
  const backlog = BACKLOGS.includes(b) ? b : 2;
  return { preset, backlog, run: replay(SCENARIOS[scenarioKey(preset, backlog)]), step: 0 };
}

export function setBacklog(state: State, backlog: number): void {
  const t = state.run.events[state.step].t;
  state.backlog = backlog;
  state.run = replay(SCENARIOS[scenarioKey("overflow", backlog)]);
  // keep the cursor near the same moment
  let k = 0;
  while (k + 1 < state.run.events.length && state.run.events[k + 1].t <= t) k++;
  state.step = k;
}

// ---- names and numbers ----------------------------------------------------

const ms = (us: number): string => `${(us / 1000).toFixed(3)} ms`;
const sec = (us: number): string => `${(us / 1e6).toFixed(3)} s`;
export const fmtT = (r: Replay, us: number): string => (r.sc.end > 1e6 ? sec(us) : ms(us));
function fmtDur(us: number): string {
  if (us < 1000) return `${Math.round(us)} µs`;
  if (us < 1e6) return `${(us / 1000).toFixed(1)} ms`;
  return `${(us / 1e6).toFixed(2)} s`;
}
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

const isLifecycle = (r: Replay): boolean => r.sc.end <= 1e6;

export function clientName(r: Replay, port: number): string {
  if (isLifecycle(r)) return "the client";
  return `c${r.clients.indexOf(port)}`;
}

function sockName(r: Replay, key: string): string {
  const [a, b] = key.split("-").map(Number);
  if (b === 0) return "the listener";
  if (a === r.sc.port) return isLifecycle(r) ? "the server's socket" : `the server's socket for ${clientName(r, b)}`;
  return clientName(r, a);
}

const show = (s: string | null): string => s ?? "closed";

// ---- narration -------------------------------------------------------------

function changesText(r: Replay, e: Event): string {
  const parts = e.changes
    .filter((c) => c.from !== c.to || c.queued)
    .filter((c) => !c.sock.endsWith("-0"))
    .map((c) => `${sockName(r, c.sock)} ${show(c.from)} → ${show(c.to)}${c.to === "ESTABLISHED" && c.sock.startsWith(`${r.sc.port}-`) ? (c.queued ? " (queued)" : " (accepted)") : ""}`);
  return parts.length ? ` ${parts.join("; ")}.`.replace(/^ (\w)/, (_, ch: string) => ` ${ch.toUpperCase()}`) : "";
}

export function title(r: Replay, e: Event): string {
  if (e.kind === "pkt") {
    const [, sp, dp, f, , , len] = r.sc.packets[e.index];
    const name = f === "S" ? "SYN" : f === "S." ? "SYN-ACK" : f.includes("F") ? "FIN" : len > 0 ? `data, ${len} bytes` : "ACK";
    const from = sp === r.sc.port ? "server" : isLifecycle(r) ? "client" : clientName(r, sp);
    const to = dp === r.sc.port ? "server" : isLifecycle(r) ? "client" : clientName(r, dp);
    return `${name}, ${from} → ${to}`;
  }
  const c = r.sc.calls[e.index];
  const who = c[0] === "server" ? "server" : isLifecycle(r) ? "client" : clientName(r, Number(c[0]));
  // a call that did not block is one event, at its return
  return `${who}: ${c[1]}() ${e.kind === "enter" ? "called" : "returns"}`;
}

/** ", acknowledging the N bytes" when a pure ACK covers the last data segment sent the other way. */
function ackedData(r: Replay, index: number): string {
  const [, sp, , , , ack] = r.sc.packets[index];
  for (let k = index - 1; k >= 0; k--) {
    const p = r.sc.packets[k];
    if (p[1] === sp || p[6] === 0) continue;
    return acks(ack, p[4] + p[6] - 1) ? `, acknowledging those ${p[6]} bytes` : "";
  }
  return "";
}

export function narrate(r: Replay, i: number): string {
  const e = r.events[i];
  const cap = r.sc.limit + 1;
  if (e.kind === "pkt") {
    const [, sp, dp, f, , , len] = r.sc.packets[e.index];
    const client = dp === r.sc.port ? sp : dp;
    const cn = clientName(r, client);
    if (f === "S" && e.syn) {
      const which = e.syn.attempt === 1 ? `SYN from ${cn}` : `Retransmitted SYN from ${cn} (attempt ${e.syn.attempt})`;
      if (e.syn.answered) {
        return `${which}. The accept queue holds ${e.syn.queue} of ${cap}, so the listener answers with SYN-ACK and keeps a request socket in SYN_RECV.`;
      }
      return `${which}. The accept queue is full (${e.syn.queue} of ${cap}), so Linux drops the SYN and counts it in ListenOverflows. ${cn} stays in SYN_SENT and will retransmit.`;
    }
    if (f === "S.") return `The listener's SYN-ACK reaches ${cn}, whose socket becomes ESTABLISHED; it answers with an ACK.`;
    const head =
      f.includes("F")
        ? `FIN from the ${sp === r.sc.port ? "server" : "client"}${f.includes(".") && e.changes.some((c) => c.to === "TIME_WAIT" && c.from === "FIN_WAIT1") ? ", carrying the ACK of the client's FIN, so the client skips FIN_WAIT2" : ""}.`
        : len > 0
          ? `${len} bytes of data from the ${sp === r.sc.port ? "server" : "client"}.`
          : e.changes.some((c) => c.queued)
            ? `The client's ACK completes the handshake. The server creates the connected socket and appends it to the accept queue (${e.queue} of ${cap}); no accept() has run.`
            : `ACK from the ${sp === r.sc.port ? "server" : "client"}${ackedData(r, e.index)}.`;
    return head + (e.changes.some((c) => c.queued) ? "" : changesText(r, e));
  }
  const c = r.sc.calls[e.index];
  const [who, call, t0, t1, ret] = c;
  const side = who === "server" ? "server" : isLifecycle(r) ? "client" : clientName(r, Number(who));
  switch (call) {
    case "listen":
      return `listen(${r.sc.limit}) makes the server's socket a listener. Linux refuses a new connection only when the accept queue already holds more than ${r.sc.limit}, so up to ${cap} completed connections can wait.`;
    case "connect": {
      if (e.kind === "enter") return `${side === "client" ? "The client" : side} calls connect(), which blocks until the three-way handshake completes.`;
      const tries = r.syns.filter((s) => s.port === Number(who) && s.t <= (t1 ?? 0)).length;
      const st = stateAt(r, sockKey(r.sc.port, Number(who)), t1 ?? 0);
      const wait = st?.queued ? " The server has not accepted it: the connection waits in the accept queue." : "";
      if (tries > 1) return `connect() returns ${fmtDur((t1 ?? 0) - t0)} after it was called: ${plural(tries - 1, "SYN was", "SYNs were")} dropped before one was answered.${wait}`;
      return `connect() returns after ${fmtDur((t1 ?? 0) - t0)}, as soon as the handshake completes.${wait}`;
    }
    case "accept":
      if (e.kind === "enter") return "The server calls accept(); the queue is empty, so it blocks.";
      return `accept() returns a new socket for the connection at the head of the queue, the one from ${clientName(r, e.took!)}. The queue now holds ${e.queue}.`;
    case "send":
      if (e.kind === "enter") return `The client calls send() with ${ret} bytes. The kernel copies them into the socket's send buffer and transmits a segment before the call returns.`;
      return `send() returns ${ret}: the bytes are in the send buffer. A successful send() says nothing about whether the peer has received them.`;
    case "recv": {
      if (e.kind === "enter") return "The server calls recv(); the receive buffer is empty, so it blocks.";
      if (ret === 0) return "recv() returns 0: the client's FIN marks the end of the byte stream.";
      const prev = r.events.slice(0, i).reverse().find((x) => x.kind !== "pkt" && r.sc.calls[x.index][0] === "server" && x.kind !== "enter");
      const from = prev ? prev.t : 0;
      const segs = r.sc.packets.filter((p) => p[2] === r.sc.port && p[6] > 0 && p[0] > from && p[0] < (t1 ?? t0)).length;
      return `recv(1024) returns ${ret} bytes, the payload of ${plural(segs, "segment")}: TCP delivers a byte stream, not the boundaries of the sender's writes.`;
    }
    case "close":
      if (e.kind === "return") return `close() returns. The descriptor is released; the kernel finishes the connection release on its own.`;
      return `The ${side} calls close(); the kernel sends a FIN.`;
    default:
      return `${call}()`;
  }
}

// ---- chart -----------------------------------------------------------------

const CLOSING = new Set(["FIN_WAIT1", "FIN_WAIT2", "CLOSE_WAIT", "CLOSING", "LAST_ACK"]);
function stateClass(iv: Interval): string {
  if (iv.state === "SYN_SENT" || iv.state === "SYN_RECV") return "skt-syn";
  if (iv.state === "ESTABLISHED") return iv.queued ? "skt-queued" : "skt-est";
  if (iv.state === "TIME_WAIT") return "skt-tw";
  if (CLOSING.has(iv.state)) return "skt-closing";
  return "skt-other";
}

interface Geo {
  w: number;
  lw: number;
  x0: number;
  x1: number;
  x: (t: number) => number;
}

function geo(r: Replay, w: number): Geo {
  const lw = w < 500 ? 40 : 62;
  const x0 = lw + 6;
  const x1 = w - 14;
  return { w, lw, x0, x1, x: (t: number) => x0 + (Math.max(0, Math.min(t, r.sc.end)) / r.sc.end) * (x1 - x0) };
}

const f1 = (v: number): string => v.toFixed(1);

function bars(r: Replay, g: Geo, key: string, y: number, h: number, labels: boolean): string {
  const out: string[] = [];
  for (const iv of r.sockets.get(key) ?? []) {
    const a = g.x(iv.t0);
    const wd = Math.max(1.2, g.x(iv.t1) - a);
    // TIME_WAIT outlasts the chart: Linux holds it for 60 s (TCP_TIMEWAIT_LEN)
    const tw = iv.state === "TIME_WAIT" && iv.t1 >= r.sc.end;
    const tip = `${iv.state}${iv.queued ? " (in accept queue)" : ""}: ${fmtT(r, iv.t0)} to ${tw ? "60 s later; the chart ends at " : ""}${fmtT(r, iv.t1)}`;
    out.push(`<rect class="${stateClass(iv)}" x="${f1(a)}" y="${f1(y)}" width="${f1(wd)}" height="${h}"><title>${esc(tip)}</title></rect>`);
    const label = iv.state === "ESTABLISHED" && iv.queued ? "queued" : tw ? "TIME_WAIT → 60 s" : iv.state;
    if (labels && wd > label.length * 6.4 + 12) {
      out.push(`<text class="skt-in" x="${f1(a + 8)}" y="${f1(y + h / 2 + 3.6)}">${label}</text>`);
    }
  }
  return out.join("");
}

function queueRow(r: Replay, g: Geo, y: number, h: number): string {
  const cap = r.sc.limit + 1;
  const top = Math.max(cap, ...r.queue.map((q) => q[1]));
  const yv = (n: number) => y + h - (n / top) * h;
  let d = "";
  let prevY = yv(0);
  const pts = r.queue.length ? r.queue : [[0, 0] as [number, number]];
  d = `M${f1(g.x(pts[0][0]))},${f1(yv(0))}`;
  for (const [t, n] of pts) {
    d += ` L${f1(g.x(t))},${f1(prevY)} L${f1(g.x(t))},${f1(yv(n))}`;
    prevY = yv(n);
  }
  d += ` L${f1(g.x1)},${f1(prevY)} L${f1(g.x1)},${f1(yv(0))} Z`;
  return `<line class="skt-base" x1="${g.x0}" x2="${g.x1}" y1="${f1(yv(0))}" y2="${f1(yv(0))}"/>
<path class="skt-qarea" d="${d}"/>
<line class="skt-cap" x1="${g.x0}" x2="${g.x1}" y1="${f1(yv(cap))}" y2="${f1(yv(cap))}"/>
<text class="skt-capt" x="${f1(g.x1 + 3)}" y="${f1(yv(cap) + 3.5)}">${cap}</text>
<text class="skt-capt" x="${f1(g.x1 + 3)}" y="${f1(yv(0) + 3.5)}">0</text>`;
}

function segRow(r: Replay, g: Geo, y: number, h: number, cur: Event): string {
  const out: string[] = [];
  r.sc.packets.forEach((p, i) => {
    const [t, sp, , f, , , len] = p;
    const down = sp !== r.sc.port;
    const cls = f.includes("S") ? "skt-p-syn" : f.includes("F") ? "skt-p-fin" : len > 0 ? "skt-p-data" : "skt-p-ack";
    const x = f1(g.x(t));
    const on = cur.kind === "pkt" && cur.index === i;
    const [ya, yb] = down ? [y + 2, y + h - 2] : [y + h - 2, y + 2];
    const tip = down ? `${x},${f1(yb)} ${f1(g.x(t) - 3.5)},${f1(yb - 6)} ${f1(g.x(t) + 3.5)},${f1(yb - 6)}` : `${x},${f1(yb)} ${f1(g.x(t) - 3.5)},${f1(yb + 6)} ${f1(g.x(t) + 3.5)},${f1(yb + 6)}`;
    out.push(`<g class="${cls}${on ? " skt-on" : ""}"><line x1="${x}" x2="${x}" y1="${f1(ya)}" y2="${f1(down ? yb - 5 : yb + 5)}"/><polygon points="${tip}"/></g>`);
  });
  return out.join("");
}

function axis(r: Replay, g: Geo, y: number): string {
  const long = r.sc.end > 1e6;
  const step = long ? (g.w < 500 ? 1e6 : 5e5) : g.w < 500 ? 20000 : 10000;
  const out: string[] = [];
  for (let t = 0; t <= r.sc.end + 1; t += step) {
    const x = f1(g.x(t));
    out.push(`<line class="skt-tick" x1="${x}" x2="${x}" y1="${f1(y)}" y2="${f1(y + 4)}"/>`);
    // the last tick sits on the right edge, so its label ends there
    const anchor = t + step > r.sc.end + 1 && g.x(t) > g.x1 - 12 ? "end" : "middle";
    out.push(`<text class="skt-axis" x="${x}" y="${f1(y + 16)}" text-anchor="${anchor}">${long ? `${t / 1e6} s` : `${t / 1000}`}</text>`);
  }
  if (!long) out.push(`<text class="skt-axis" x="${f1(g.x1)}" y="${f1(y + 30)}" text-anchor="end">ms after start</text>`);
  return `<line class="skt-base" x1="${g.x0}" x2="${g.x1}" y1="${f1(y)}" y2="${f1(y)}"/>${out.join("")}`;
}

export function chart(state: State, w: number = W): string {
  const r = state.run;
  const g = geo(r, w);
  const e = r.events[state.step];
  const out: string[] = [];
  let y = 6;
  const label = (text: string, yy: number) => out.push(`<text class="skt-label" x="${g.lw}" y="${f1(yy)}" text-anchor="end">${esc(text)}</text>`);
  if (isLifecycle(r)) {
    const c = r.clients[0];
    const RH = 30;
    label("client", y + 15 + 4);
    out.push(bars(r, g, sockKey(c, r.sc.port), y + 7, 16, true));
    y += RH;
    label("wire", y + 15 + 4);
    out.push(segRow(r, g, y + 1, 28, e));
    y += RH;
    label("server", y + 15 + 4);
    out.push(bars(r, g, sockKey(r.sc.port, c), y + 7, 16, true));
    y += RH;
    label("queue", y + 17 + 4);
    out.push(queueRow(r, g, y + 6, 24));
    y += 36;
  } else {
    label("queue", y + 17 + 4);
    out.push(queueRow(r, g, y + 4, 28));
    y += 40;
    r.clients.forEach((c, k) => {
      label(`c${k}`, y + 11 + 4);
      out.push(bars(r, g, sockKey(c, r.sc.port), y + 4, 11, w >= 500));
      out.push(bars(r, g, sockKey(r.sc.port, c), y + 16, 4, false));
      for (const s of r.syns.filter((s) => s.port === c)) {
        const x = g.x(s.t);
        const yy = y + 9.5;
        out.push(
          s.answered
            ? `<circle class="skt-synok" cx="${f1(x)}" cy="${f1(yy)}" r="2.6"><title>${esc(`SYN at ${fmtT(r, s.t)}, answered`)}</title></circle>`
            : `<g class="skt-drop"><title>${esc(`SYN at ${fmtT(r, s.t)}, dropped (queue full)`)}</title><path class="skt-halo" d="M${f1(x - 3.2)},${f1(yy - 3.2)}L${f1(x + 3.2)},${f1(yy + 3.2)}M${f1(x - 3.2)},${f1(yy + 3.2)}L${f1(x + 3.2)},${f1(yy - 3.2)}"/><line x1="${f1(x - 3.2)}" x2="${f1(x + 3.2)}" y1="${f1(yy - 3.2)}" y2="${f1(yy + 3.2)}"/><line x1="${f1(x - 3.2)}" x2="${f1(x + 3.2)}" y1="${f1(yy + 3.2)}" y2="${f1(yy - 3.2)}"/></g>`,
        );
      }
      y += 24;
    });
    y += 2;
  }
  out.push(axis(r, g, y));
  const cx = f1(g.x(e.t));
  // what has not happened yet is faded
  // what has not happened yet is faded (from just past the cursor, so the
  // current segment's arrow stays at full strength)
  const fx = g.x(e.t) + 2;
  if (fx < g.x1 + 1) out.push(`<rect class="skt-future" x="${f1(fx)}" y="0" width="${f1(g.x1 + 1 - fx)}" height="${f1(y)}"/>`);
  out.push(`<line class="skt-cursor" x1="${cx}" x2="${cx}" y1="2" y2="${f1(y)}"/>`);
  const h = y + (isLifecycle(r) ? 36 : 22);
  const aria = `Event ${state.step + 1} of ${r.events.length} at ${fmtT(r, e.t)}: ${title(r, e)}. ${readoutText(state)}`;
  return `<svg class="skt-svg" viewBox="0 0 ${w} ${f1(h)}" role="img" aria-label="${esc(aria)}">${out.join("")}</svg>`;
}

// ---- readout ---------------------------------------------------------------

export function readoutItems(state: State): [string, string][] {
  const r = state.run;
  const e = r.events[state.step];
  const t = e.t;
  const cap = r.sc.limit + 1;
  const q = queueAt(r, t);
  if (isLifecycle(r)) {
    const c = r.clients[0];
    const cs = stateAt(r, sockKey(c, r.sc.port), t);
    const ss = stateAt(r, sockKey(r.sc.port, c), t);
    return [
      ["client", cs ? cs.state : "no connection"],
      ["server's socket", ss ? `${ss.state}${ss.state === "ESTABLISHED" ? (ss.queued ? ", queued" : ", accepted") : ""}` : "none"],
      ["accept queue", `${q} of ${cap}`],
    ];
  }
  let synSent = 0;
  let est = 0;
  let acc = 0;
  for (const c of r.clients) {
    const cs = stateAt(r, sockKey(c, r.sc.port), t);
    if (cs?.state === "SYN_SENT") synSent++;
    if (cs?.state === "ESTABLISHED") est++;
    const ss = stateAt(r, sockKey(r.sc.port, c), t);
    if (ss?.state === "ESTABLISHED" && !ss.queued) acc++;
  }
  return [
    ["accept queue", `${q} of ${cap}`],
    ["clients in SYN_SENT", String(synSent)],
    ["connected", String(est)],
    ["accepted", String(acc)],
    ["SYNs dropped", String(dropsBy(r, t))],
  ];
}

export function readoutText(state: State): string {
  return readoutItems(state)
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");
}

export function readout(state: State): string {
  return readoutItems(state)
    .map(([k, v]) => `<span class="skt-chip"><span class="skt-k">${esc(k)}</span> <b>${esc(v)}</b></span>`)
    .join("");
}

export function stepLabel(state: State): string {
  const r = state.run;
  return `${fmtT(r, r.events[state.step].t)}, event ${state.step + 1} of ${r.events.length}`;
}

export function legend(state: State): string {
  const items: [string, string][] = isLifecycle(state.run)
    ? [
        ["skt-syn", "SYN_SENT / SYN_RECV"],
        ["skt-queued", "ESTABLISHED, in accept queue"],
        ["skt-est", "ESTABLISHED, accepted"],
        ["skt-closing", "FIN_WAIT1 / CLOSE_WAIT / LAST_ACK"],
        ["skt-tw", "TIME_WAIT"],
      ]
    : [
        ["skt-syn", "SYN_SENT"],
        ["skt-est", "ESTABLISHED (client); accepted (thin bar, server)"],
        ["skt-queued", "in accept queue (thin bar)"],
      ];
  const sw = items.map(([cls, text]) => `<span class="skt-leg"><svg viewBox="0 0 14 10" aria-hidden="true"><rect class="${cls}" x="0" y="0" width="14" height="10"/></svg><span>${esc(text)}</span></span>`);
  if (!isLifecycle(state.run)) {
    sw.push(`<span class="skt-leg"><svg viewBox="0 0 14 10" aria-hidden="true"><circle class="skt-synok" cx="7" cy="5" r="3"/></svg><span>SYN answered</span></span>`);
    sw.push(`<span class="skt-leg"><svg viewBox="0 0 14 10" aria-hidden="true"><g class="skt-drop"><line x1="3.5" x2="10.5" y1="1.5" y2="8.5"/><line x1="3.5" x2="10.5" y1="8.5" y2="1.5"/></g></svg><span>SYN dropped</span></span>`);
  } else {
    sw.push(`<span class="skt-leg"><svg viewBox="0 0 14 10" aria-hidden="true"><rect class="skt-qarea" x="0" y="0" width="14" height="10"/></svg><span>accept-queue length</span></span>`);
    const arrows: [string, string][] = [
      ["skt-p-syn", "SYN / SYN-ACK"],
      ["skt-p-data", "data"],
      ["skt-p-ack", "ACK"],
      ["skt-p-fin", "FIN"],
    ];
    for (const [cls, text] of arrows) {
      sw.push(`<span class="skt-leg"><svg viewBox="0 0 14 10" aria-hidden="true"><g class="${cls}"><line x1="7" x2="7" y1="0.5" y2="5"/><polygon points="7,9.5 3.8,4.5 10.2,4.5"/></g></svg><span>${text}</span></span>`);
    }
  }
  return sw.join("");
}

export function render(props: Props = {}): string {
  const state = initialState(props);
  const r = state.run;
  const n = r.events.length;
  const backlogs =
    state.preset === "overflow"
      ? `<div class="skt-backlog" role="group" aria-label="listen() backlog"><span class="skt-bl">listen() backlog</span>${BACKLOGS.map((b) => `<button type="button" name="b${b}" aria-pressed="${b === state.backlog}" disabled>${b}</button>`).join("")}</div>`
      : "";
  const caption =
    state.preset === "overflow"
      ? "Replay of run 1 of 5 at the chosen backlog (Linux 6.18, loopback). Each row is one client socket; the thin bar under it is the server's socket for that connection. States are derived from the captured segments and syscalls and agree with the kernel's /proc/net/tcp samples."
      : "Replay of one recorded connection (Linux 6.18, loopback, run 1 of 5). The client and server follow a fixed script of syscalls; arrows on the wire row are the captured segments (down: client to server). States are derived from those segments and agree with the kernel's /proc/net/tcp samples. On loopback a segment is received microseconds after it is sent, so SYN_SENT, SYN_RECV and LAST_ACK are too short to see at this scale.";
  return `<figure class="skt" data-preset="${state.preset}" data-backlog="${state.backlog}">
${backlogs}<div class="skt-chart" data-part="chart">${chart(state)}</div>
<div class="skt-legend" data-part="legend">${legend(state)}</div>
<div class="skt-steps">
<button type="button" name="first" aria-label="First event" disabled>⏮</button>
<button type="button" name="prev" aria-label="Previous event" disabled>◀</button>
<button type="button" name="next" aria-label="Next event" disabled>▶</button>
<button type="button" name="last" aria-label="Last event" disabled>⏭</button>
<input type="range" name="step" min="0" max="${n - 1}" value="0" step="1" aria-label="Event" aria-valuetext="${esc(stepLabel(state))}" disabled>
</div>
<p class="skt-now"><output name="when">${esc(stepLabel(state))}</output> <b data-part="title">${esc(title(r, r.events[0]))}</b></p>
<p class="skt-narration" data-part="narration" aria-live="polite">${esc(narrate(r, 0))}</p>
<div class="skt-readout" data-part="readout">${readout(state)}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
