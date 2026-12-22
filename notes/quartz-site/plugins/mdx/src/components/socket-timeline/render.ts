// Markup for the socket timeline, a static figure replayed at build time from
// recorded syscalls and loopback segments.
//   lifecycle: one connection. Rows for the client's calls, the client
//              socket's state, the segments on the wire, the server socket's
//              state, the server's calls and the listener's accept queue.
//   overflow:  the same eight clients against listen() backlogs of 1, 2 and 4,
//              one panel per backlog: the accept queue, then a row per client
//              with its state, the server's socket for it, and every SYN
//              (answered or dropped).

import { esc } from "../../shared/format";
import { replay, SCENARIOS, scenarioKey, sockKey, type Interval, type Replay } from "./model";

export interface Props {
  preset?: unknown;
}

export type Preset = "lifecycle" | "overflow";

export const W = 640;
/** The lifecycle chart is drawn twice; CSS shows this narrower one at phone width so its labels stay legible. */
export const W_NARROW = 400;
/** The backlogs the overflow preset draws, one panel each. */
export const OVERFLOW_BACKLOGS = [1, 2, 4];

export const presetOf = (props: Props): Preset => (props.preset === "overflow" ? "overflow" : "lifecycle");

export function runFor(preset: Preset, backlog = 2): Replay {
  return replay(SCENARIOS[scenarioKey(preset, backlog)]);
}

// ---- names and numbers ----------------------------------------------------

const ms = (us: number): string => `${(us / 1000).toFixed(3)} ms`;
const sec = (us: number): string => `${(us / 1e6).toFixed(3)} s`;
export const fmtT = (r: Replay, us: number): string => (r.sc.end > 1e6 ? sec(us) : ms(us));
const isLifecycle = (r: Replay): boolean => r.sc.end <= 1e6;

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
    // the narrow drawing sets its in-bar labels at 12px (CSS), the wide one at 10px
    const room = g.w < 500 ? label.length * 7 + 10 : label.length * 6.4 + 12;
    if (labels && wd > room) {
      out.push(`<text class="skt-in" x="${f1(a + 8)}" y="${f1(y + h / 2 + (g.w < 500 ? 4.2 : 3.6))}">${label}</text>`);
    }
  }
  return out.join("");
}

function queueRow(r: Replay, g: Geo, y: number, h: number): string {
  const cap = r.sc.limit + 1;
  const top = Math.max(cap, ...r.queue.map((q) => q[1]));
  const yv = (n: number) => y + h - (n / top) * h;
  let prevY = yv(0);
  const pts = r.queue.length ? r.queue : [[0, 0] as [number, number]];
  let d = `M${f1(g.x(pts[0][0]))},${f1(yv(0))}`;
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

function segRow(r: Replay, g: Geo, y: number, h: number): string {
  const out: string[] = [];
  for (const p of r.sc.packets) {
    const [t, sp, , f, , , len] = p;
    const down = sp !== r.sc.port;
    const cls = f.includes("S") ? "skt-p-syn" : f.includes("F") ? "skt-p-fin" : len > 0 ? "skt-p-data" : "skt-p-ack";
    const x = f1(g.x(t));
    const [ya, yb] = down ? [y + 2, y + h - 2] : [y + h - 2, y + 2];
    const tip = down ? `${x},${f1(yb)} ${f1(g.x(t) - 3.5)},${f1(yb - 6)} ${f1(g.x(t) + 3.5)},${f1(yb - 6)}` : `${x},${f1(yb)} ${f1(g.x(t) - 3.5)},${f1(yb + 6)} ${f1(g.x(t) + 3.5)},${f1(yb + 6)}`;
    out.push(`<g class="${cls}"><line x1="${x}" x2="${x}" y1="${f1(ya)}" y2="${f1(down ? yb - 5 : yb + 5)}"/><polygon points="${tip}"/></g>`);
  }
  return out.join("");
}

export interface CallMark {
  side: "client" | "server";
  name: string;
  t0: number;
  t1: number | null;
  label: string;
}

/** The recorded calls of one side; back-to-back sends that start within `merge` µs are one mark. */
export function callMarks(r: Replay, side: "client" | "server", merge = 1000): CallMark[] {
  const out: CallMark[] = [];
  for (const [who, call, t0, t1, ret] of r.sc.calls) {
    if (call === "bind" || (who === "server") !== (side === "server")) continue;
    const label = call === "recv" || call === "send" ? `${call} → ${ret}` : call === "listen" ? `listen(${r.sc.limit})` : call;
    const prev = out[out.length - 1];
    if (call === "send" && prev && prev.name === "send" && t0 - prev.t0 < merge) {
      prev.t1 = t1;
      prev.label = `${prev.label}, ${ret}`;
      continue;
    }
    out.push({ side, name: call, t0, t1, label });
  }
  return out;
}

/** A row of syscalls: a tick at entry, a bar while the call was blocked, the name beside it. Labels that
 * would overlap the previous one drop to a second line. */
function callRow(r: Replay, g: Geo, side: "client" | "server", y: number, below: boolean): string {
  const out: string[] = [];
  const charW = g.w < 500 ? 6.6 : 5.6;
  let lastEnd = [-Infinity, -Infinity];
  for (const c of callMarks(r, side)) {
    const a = g.x(c.t0);
    const b = g.x(c.t1 ?? r.sc.end);
    const blocked = b - a > 3;
    const by = below ? y + 1 : y + 22;
    out.push(blocked ? `<rect class="skt-callbar" x="${f1(a)}" y="${f1(by - 1.5)}" width="${f1(b - a)}" height="3"/>` : "");
    out.push(`<line class="skt-calltick" x1="${f1(a)}" x2="${f1(a)}" y1="${f1(by - 4)}" y2="${f1(by + 4)}"/>`);
    const line = a >= lastEnd[0] ? 0 : a >= lastEnd[1] ? 1 : 0;
    lastEnd[line] = a + c.label.length * charW + 8;
    const ty = below ? y + 15 + line * 11 : y + 15 - line * 11;
    out.push(`<text class="skt-call" x="${f1(a + 2)}" y="${f1(ty)}"><title>${esc(`${c.name}() ${fmtT(r, c.t0)}${c.t1 === null ? ", still blocked at the end of the recording" : ` to ${fmtT(r, c.t1)}`}`)}</title>${esc(c.label)}</text>`);
  }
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

export function chart(r: Replay, w: number = W): string {
  const g = geo(r, w);
  const out: string[] = [];
  let y = 6;
  const label = (text: string, yy: number) => out.push(`<text class="skt-label" x="${g.lw}" y="${f1(yy)}" text-anchor="end">${esc(text)}</text>`);
  let aria: string;
  if (isLifecycle(r)) {
    const c = r.clients[0];
    const RH = 30;
    label("calls", y + 15 + 4);
    out.push(callRow(r, g, "client", y, false));
    y += RH;
    label("client", y + 15 + 4);
    out.push(bars(r, g, sockKey(c, r.sc.port), y + 7, 16, true));
    y += RH;
    label("wire", y + 15 + 4);
    out.push(segRow(r, g, y + 1, 28));
    y += RH;
    label("server", y + 15 + 4);
    out.push(bars(r, g, sockKey(r.sc.port, c), y + 7, 16, true));
    y += RH;
    label("calls", y + 11 + 4);
    out.push(callRow(r, g, "server", y, true));
    y += RH + 4;
    label("queue", y + 17 + 4);
    out.push(queueRow(r, g, y + 6, 24));
    y += 36;
    aria = `One recorded connection over ${fmtT(r, r.sc.end)}: the client's and server's calls, both sockets' TCP states, ${r.sc.packets.length} segments and the accept queue`;
  } else {
    label("queue", y + 15 + 4);
    out.push(queueRow(r, g, y + 4, 24));
    y += 36;
    r.clients.forEach((c, k) => {
      label(`c${k}`, y + 9 + 3);
      out.push(bars(r, g, sockKey(c, r.sc.port), y + 3, 10, w >= 500));
      out.push(bars(r, g, sockKey(r.sc.port, c), y + 14, 3, false));
      for (const s of r.syns.filter((s) => s.port === c)) {
        const x = g.x(s.t);
        const yy = y + 8;
        out.push(
          s.answered
            ? `<circle class="skt-synok" cx="${f1(x)}" cy="${f1(yy)}" r="2.6"><title>${esc(`SYN at ${fmtT(r, s.t)}, answered`)}</title></circle>`
            : `<g class="skt-drop"><title>${esc(`SYN at ${fmtT(r, s.t)}, dropped (queue full)`)}</title><path class="skt-halo" d="M${f1(x - 3.2)},${f1(yy - 3.2)}L${f1(x + 3.2)},${f1(yy + 3.2)}M${f1(x - 3.2)},${f1(yy + 3.2)}L${f1(x + 3.2)},${f1(yy - 3.2)}"/><line x1="${f1(x - 3.2)}" x2="${f1(x + 3.2)}" y1="${f1(yy - 3.2)}" y2="${f1(yy + 3.2)}"/><line x1="${f1(x - 3.2)}" x2="${f1(x + 3.2)}" y1="${f1(yy + 3.2)}" y2="${f1(yy - 3.2)}"/></g>`,
        );
      }
      y += 20;
    });
    y += 2;
    aria = `listen() backlog ${r.sc.limit}: ${r.clients.length} clients, ${r.syns.filter((s) => !s.answered).length} SYNs dropped`;
  }
  out.push(axis(r, g, y));
  const h = y + (isLifecycle(r) ? 36 : 22);
  return `<svg class="skt-svg" viewBox="0 0 ${w} ${f1(h)}" role="img" aria-label="${esc(aria)}">${out.join("")}</svg>`;
}

// ---- overflow summary ---------------------------------------------------------

export interface OverflowSummary {
  backlog: number;
  immediate: number;
  waited: number;
  drops: number;
  /** connect() durations of the clients that had a SYN dropped, µs */
  waitMin: number;
  waitMax: number;
  overflows: number | null;
}

export function overflowSummary(backlog: number): OverflowSummary {
  const r = runFor("overflow", backlog);
  const waits: number[] = [];
  let immediate = 0;
  for (const [who, call, t0, t1] of r.sc.calls) {
    if (call !== "connect" || t1 === null) continue;
    const dropped = r.syns.some((s) => s.port === Number(who) && !s.answered);
    if (dropped) waits.push(t1 - t0);
    else immediate++;
  }
  return {
    backlog,
    immediate,
    waited: waits.length,
    drops: r.syns.filter((s) => !s.answered).length,
    waitMin: waits.length ? Math.min(...waits) : 0,
    waitMax: waits.length ? Math.max(...waits) : 0,
    overflows: r.sc.counters?.ListenOverflows ?? null,
  };
}

function overflowHead(s: OverflowSummary): string {
  const waited = s.waited ? `; the other ${s.waited} had ${s.drops} SYNs dropped and connected after ${(s.waitMin / 1e6).toFixed(2)} to ${(s.waitMax / 1e6).toFixed(2)} s` : "";
  const counter = s.overflows !== null ? `; ListenOverflows +${s.overflows}` : "";
  return `<b>listen() backlog ${s.backlog}</b>: ${s.immediate} clients connected at once${waited}${counter}.`;
}

// ---- legend and figure ---------------------------------------------------------

export function legend(preset: Preset): string {
  const items: [string, string][] =
    preset === "lifecycle"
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
  sw.push(`<span class="skt-leg"><svg viewBox="0 0 14 10" aria-hidden="true"><rect class="skt-qarea" x="0" y="0" width="14" height="10"/></svg><span>accept-queue length</span></span>`);
  if (preset === "overflow") {
    sw.push(`<span class="skt-leg"><svg viewBox="0 0 14 10" aria-hidden="true"><circle class="skt-synok" cx="7" cy="5" r="3"/></svg><span>SYN answered</span></span>`);
    sw.push(`<span class="skt-leg"><svg viewBox="0 0 14 10" aria-hidden="true"><g class="skt-drop"><line x1="3.5" x2="10.5" y1="1.5" y2="8.5"/><line x1="3.5" x2="10.5" y1="8.5" y2="1.5"/></g></svg><span>SYN dropped</span></span>`);
  } else {
    const arrows: [string, string][] = [
      ["skt-p-syn", "SYN / SYN-ACK"],
      ["skt-p-data", "data"],
      ["skt-p-ack", "ACK"],
      ["skt-p-fin", "FIN"],
    ];
    for (const [cls, text] of arrows) {
      sw.push(`<span class="skt-leg"><svg viewBox="0 0 14 10" aria-hidden="true"><g class="${cls}"><line x1="7" x2="7" y1="0.5" y2="5"/><polygon points="7,9.5 3.8,4.5 10.2,4.5"/></g></svg><span>${text}</span></span>`);
    }
    sw.push(`<span class="skt-leg"><svg viewBox="0 0 14 10" aria-hidden="true"><rect class="skt-callbar" x="0" y="3.5" width="14" height="3"/><line class="skt-calltick" x1="1" x2="1" y1="0" y2="10"/></svg><span>call, and time blocked in it</span></span>`);
  }
  return sw.join("");
}

const both = (r: Replay): string => `<div class="skt-chart skt-wide">${chart(r, W)}</div><div class="skt-chart skt-narrow">${chart(r, W_NARROW)}</div>`;

export function render(props: Props = {}): string {
  const preset = presetOf(props);
  if (preset === "overflow") {
    // one width only: at phone width the style enlarges the labels instead
    const panels = OVERFLOW_BACKLOGS.map((b) => `<div class="skt-panel"><p class="skt-phead">${overflowHead(overflowSummary(b))}</p><div class="skt-chart">${chart(runFor("overflow", b), W)}</div></div>`).join("");
    return `<figure class="skt skt-overflow">
${panels}
<div class="skt-legend">${legend(preset)}</div>
<figcaption>${esc(`Replay of run 1 of 5 at each backlog (Linux 6.18, loopback): eight clients call connect() 20 ms apart while the server sleeps for 2.5 s after listen(). Each row is one client socket; the thin bar under it is the server's socket for that connection. States are derived from the captured segments and syscalls and agree with the kernel's /proc/net/tcp samples; ListenOverflows is the kernel's counter for the run.`)}</figcaption>
</figure>`;
  }
  const r = runFor("lifecycle");
  return `<figure class="skt skt-lifecycle">
${both(r)}
<div class="skt-legend">${legend(preset)}</div>
<figcaption>${esc("Replay of one recorded connection (Linux 6.18, loopback, run 1 of 5). The rows above and below the sockets are the client's and the server's syscalls as recorded; arrows on the wire row are the captured segments (down: client to server). States are derived from those segments and agree with the kernel's /proc/net/tcp samples. On loopback a segment is received microseconds after it is sent, so SYN_SENT, SYN_RECV and LAST_ACK are too short to see at this scale.")}</figcaption>
</figure>`;
}
