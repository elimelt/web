// Markup for the UDP demultiplexing figure. The build renders the opening
// socket table and datagrams, delivered by the same model the browser runs,
// with every control disabled; the client redraws from these functions after
// each edit.

import { esc } from "../../shared/format";
import {
  OPTS,
  PRESET,
  WILDCARD,
  WORLD,
  build,
  deliver,
  toGram,
  type Delivery,
  type Opt,
  type Row,
  type Score,
  type Table,
} from "./model";

export interface Datagram {
  src: number;
  dst: string;
  port: number;
}

export interface State {
  rows: Row[];
  grams: Datagram[];
  /** The datagram whose scoring the table shows. */
  sel: number;
}

export const initialState = (): State => ({
  rows: PRESET.rows.map((r) => ({ ...r })),
  grams: PRESET.grams.map((g) => ({ ...g })),
  sel: 1,
});

export const MAX_ROWS = 7;
export const MAX_GRAMS = 9;
export const GRAM_PORTS = [...WORLD.ports, 9];

export function analyze(s: State): { table: Table; deliveries: Delivery[] } {
  const table = build(s.rows, WORLD);
  const deliveries = s.grams.map((g) => deliver(table, toGram(WORLD, g)));
  return { table, deliveries };
}

const OPT_LABEL: Record<Opt, string> = { none: "none", reuseaddr: "REUSEADDR", reuseport: "REUSEPORT" };
const ep = (e: { addr: string; port: number }) => `${e.addr}:${e.port}`;
const sockName = (i: number) => `socket ${i + 1}`;

const options = (values: (string | number)[], labels: string[], chosen: string | number) =>
  values.map((v, k) => `<option value="${v}"${v === chosen ? " selected" : ""}>${esc(labels[k])}</option>`).join("");

function scoreCell(t: Table, i: number, d: Delivery | undefined, g: Datagram | undefined): string {
  const s = t.socks[i];
  if (!s.bound) return `<span class="udp-demux-x">not bound</span>`;
  if (!d || !g) return "";
  const sc: Score | undefined = d.scores.get(i);
  if (d.how === "four-tuple") {
    if (d.to === i) return `<span class="udp-demux-pts">exact</span><span class="udp-demux-terms">four-tuple match</span>`;
    return `<span class="udp-demux-x">not reached</span>`;
  }
  if (!sc) {
    if (s.port !== g.port) return `<span class="udp-demux-x">other port</span>`;
    if (s.rcv === WILDCARD && d.phase === "specific") return `<span class="udp-demux-x">not reached</span>`;
    return `<span class="udp-demux-x">other address</span>`;
  }
  if (sc.total < 0) {
    const why = { port: "other port", addr: "other address", "peer-addr": "other peer", "peer-port": "other peer port" }[sc.miss!];
    return `<span class="udp-demux-x">${why}</span>`;
  }
  return `<span class="udp-demux-pts">${sc.total}</span>${sc.terms.length > 1 ? `<span class="udp-demux-terms">${sc.terms.map((x) => x.points).join("+")}</span>` : ""}`;
}

function bindCell(t: Table, i: number): string {
  const s = t.socks[i];
  if (!s.bound) return `<span class="udp-demux-err">EADDRINUSE</span>`;
  const r = s.daddr !== null && s.rcv !== WILDCARD ? `${s.rcv}:${s.port}` : `${s.rcv}:${s.port}`;
  const group = s.group !== null && t.groups[s.group].socks.length > 1 ? ` <span class="udp-demux-grp">group ${groupLabel(t, s.group)}</span>` : "";
  return `<span class="udp-demux-ok">${esc(r)}</span>${group}`;
}

/** A group is named after its members, so a reader can see who shares it. */
const groupLabel = (t: Table, g: number) => `{${[...t.groups[g].socks].sort((a, b) => a - b).map((i) => i + 1).join(",")}}`;

export function sockRows(s: State, a = analyze(s)): string {
  const d = a.deliveries[s.sel];
  const g = s.grams[s.sel];
  const head = `<div class="udp-demux-sockhead" aria-hidden="true"><span>#</span><span>bind to</span><span>port</span><span>SO_ option</span><span>connect to</span><span>bound as</span><span>score</span><span></span></div>`;
  const rows = s.rows
    .map((r, i) => {
      const win = d && d.to === i;
      const cand = d && d.how === "reuseport" && d.candidates.includes(i);
      return [
        `<div class="udp-demux-sock${win ? " udp-demux-win" : ""}${cand && !win ? " udp-demux-cand" : ""}" data-row="${i}">`,
        `<span class="udp-demux-n">${i + 1}</span>`,
        `<select name="addr" data-row="${i}" aria-label="Socket ${i + 1} local address" disabled>${options(WORLD.hosts, WORLD.hosts, r.addr)}</select>`,
        `<select name="port" data-row="${i}" aria-label="Socket ${i + 1} port" disabled>${options(WORLD.ports, WORLD.ports.map(String), r.port)}</select>`,
        `<select name="opt" data-row="${i}" aria-label="Socket ${i + 1} option" disabled>${options(OPTS, OPTS.map((o) => OPT_LABEL[o]), r.opt)}</select>`,
        `<select name="peer" data-row="${i}" aria-label="Socket ${i + 1} connected peer" disabled>${options(
          ["none", ...WORLD.peers.map((_, k) => String(k))],
          ["not connected", ...WORLD.peers.map(ep)],
          r.peer === null ? "none" : String(r.peer),
        )}</select>`,
        `<span class="udp-demux-bind">${bindCell(a.table, i)}</span>`,
        `<span class="udp-demux-score">${scoreCell(a.table, i, d, g)}</span>`,
        `<button type="button" name="drop-sock" value="${i}" class="udp-demux-del" aria-label="Close socket ${i + 1}" disabled>×</button>`,
        `</div>`,
      ].join("");
    })
    .join("");
  return head + rows;
}

function outcome(s: State, d: Delivery): string {
  if (d.to === null) return `<span class="udp-demux-icmp">ICMP port unreachable</span>`;
  const how = { "four-tuple": "exact match", score: "best score", reuseport: "reuseport hash", none: "" }[d.how];
  return `<span class="udp-demux-to">→ ${sockName(d.to)}</span><span class="udp-demux-how">${how}</span>`;
}

export function gramRows(s: State, a = analyze(s)): string {
  return s.grams
    .map((g, k) => {
      const src = WORLD.senders[g.src];
      const label = `${ep(src)} → ${g.dst}:${g.port}`;
      return [
        `<div class="udp-demux-gram${k === s.sel ? " udp-demux-on" : ""}">`,
        `<button type="button" name="pick" value="${k}" class="udp-demux-pick" aria-pressed="${k === s.sel}" disabled>`,
        `<span class="udp-demux-addr">${esc(label)}</span>${outcome(s, a.deliveries[k])}</button>`,
        `<button type="button" name="drop-gram" value="${k}" class="udp-demux-del" aria-label="Remove datagram ${esc(label)}" disabled>×</button>`,
        `</div>`,
      ].join("");
    })
    .join("");
}

export function explain(s: State, a = analyze(s)): string {
  const d = a.deliveries[s.sel];
  const g = s.grams[s.sel];
  if (!d || !g) return "Send a datagram to see how the kernel picks its socket.";
  const dst = `${g.dst}:${g.port}`;
  const src = ep(WORLD.senders[g.src]);
  if (d.to === null)
    return `No socket is bound to ${dst} or to ${WILDCARD}:${g.port} in a way that matches ${src}, so the datagram is dropped and the host sends ICMP port unreachable to ${src}.`;
  const t = a.table;
  if (d.how === "four-tuple")
    return `${cap(sockName(d.to))} is connected to ${src} and bound to ${dst}, so the lookup of connected sockets by exact four-tuple finds it before any socket is scored.`;
  const chain = d.phase === "specific" ? `sockets bound to ${dst}` : `sockets bound to ${WILDCARD}:${g.port}`;
  const first = d.phase === "wildcard" ? `No socket bound to ${dst} matches, so the kernel scores the ${chain}. ` : `The kernel scores the ${chain} first; sockets bound to ${WILDCARD} are consulted only if none matches. `;
  if (d.how === "reuseport") {
    const s0 = t.socks[d.to];
    return `${first}The best score belongs to an SO_REUSEPORT group ({${d.candidates.map((i) => i + 1).join(",")}} on ${s0.rcv}:${s0.port}), and a hash of the four-tuple picks ${sockName(d.to)}. The kernel keys that hash with a secret chosen at boot, so the member differs between machines; every datagram of one flow goes to the same member.`;
  }
  const sc = d.scores.get(d.to)!;
  return `${first}${cap(sockName(d.to))} scores ${sc.total} (${sc.terms.map((x) => `${x.points} for ${x.label}`).join(", ")}), the highest.`;
}

const cap = (x: string) => x[0].toUpperCase() + x.slice(1);

export function composer(): string {
  return [
    `<label>from <select name="g-src" disabled>${options(WORLD.senders.map((_, k) => String(k)), WORLD.senders.map(ep), "0")}</select></label>`,
    `<label>to <select name="g-dst" disabled>${options(WORLD.hosts.slice(1), WORLD.hosts.slice(1), WORLD.hosts[1])}</select></label>`,
    `<label>port <select name="g-port" disabled>${options(GRAM_PORTS, GRAM_PORTS.map(String), GRAM_PORTS[0])}</select></label>`,
    `<button type="button" name="send" disabled>Send</button>`,
  ].join("");
}

const CAPTION =
  "A simulation of the Linux 6.18 IPv4 UDP lookup (net/ipv4/udp.c), checked against deliveries recorded on a Linux 6.18 host. The host has addresses 192.0.2.10 and 198.51.100.10; sockets bind, set their option and connect in table order. Pick a datagram to see each socket's score for it: 2 for an IPv4 socket, 4 more for each of a connected peer's address and port that match, and −1 (no match) otherwise.";

export function render(): string {
  const s = initialState();
  const a = analyze(s);
  return [
    `<figure class="udp-demux">`,
    `<div class="udp-demux-sec"><span class="udp-demux-title">Sockets</span><button type="button" name="add-sock" disabled>Add socket</button></div>`,
    `<div class="udp-demux-socks" data-part="socks">${sockRows(s, a)}</div>`,
    `<div class="udp-demux-sec"><span class="udp-demux-title">Incoming datagrams</span></div>`,
    `<div class="udp-demux-grams" data-part="grams">${gramRows(s, a)}</div>`,
    `<div class="udp-demux-compose">${composer()}</div>`,
    `<p class="udp-demux-why" data-part="why" aria-live="polite">${esc(explain(s, a))}</p>`,
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}
