// A LAN of five hosts running ARP with Linux's neighbor state machine
// (net/core/neighbour.c, net/ipv4/arp.c) at default settings:
// base_reachable_time 30 s, randomized per host to [15, 45) s and redrawn
// every 300 s; delay_first_probe_time 5 s; retrans_time 1 s; 3 broadcast
// solicitations for an unresolved address and 3 unicast probes for a stale
// one; locktime 1 s; arp_accept 0, so unsolicited ARP updates only existing
// entries. Time is in milliseconds and a frame takes 1 ms to arrive.
//
// reference.py beside the ARP note implements the same rules separately and
// must produce the same frames and tables for the same command scripts.

import { mulberry32 } from "../../shared/random";

export const BASE_REACHABLE = 30000;
export const DELAY_PROBE = 5000;
export const RETRANS = 1000;
export const MCAST_PROBES = 3;
export const UCAST_PROBES = 3;
export const LOCKTIME = 1000;
export const REDRAW = 300000;
export const REMOTE_RTT = 20;
export const HOSTS = ["A", "B", "C", "R", "M"] as const;
export type HostId = (typeof HOSTS)[number];
export const BROADCAST = "ff:ff:ff:ff:ff:ff";
export const ROUTER_IP = "10.0.0.1";

const MACS: Record<HostId, string> = { A: "0a", B: "0b", C: "0c", R: "01", M: "66" };
export const macOf = (h: HostId): string => `00:00:5e:00:53:${MACS[h]}`;
export const INITIAL_IPS: Record<HostId, string[]> = { A: ["10.0.0.2"], B: ["10.0.0.5"], C: ["10.0.0.9"], R: [ROUTER_IP], M: ["10.0.0.66"] };
export const onSubnet = (ip: string): boolean => /^10\.0\.0\.\d+$/.test(ip);

export type State = "INCOMPLETE" | "REACHABLE" | "STALE" | "DELAY" | "PROBE" | "FAILED";

export interface Entry {
  ip: string;
  mac: string | null;
  state: State;
  confirmed: number;
  updated: number;
  used: number;
  probes: number;
  timer: number | null;
  queue: Packet[];
}

export interface Packet {
  src: string;
  dst: string;
  kind: "echo-request" | "echo-reply";
}

export interface Frame {
  t: number;
  from: HostId;
  /** Ethernet destination: a host, or "all" for broadcast. */
  to: HostId | "all";
  dstMac: string;
  text: string;
  arp?: { op: 1 | 2; sha: string; spa: string; tha: string; tpa: string };
  ip?: Packet;
}

interface Host {
  id: HostId;
  ips: string[];
  table: Map<string, Entry>;
  reach: number;
}

type Ev =
  | { t: number; seq: number; kind: "deliver"; host: HostId; frame: Frame }
  | { t: number; seq: number; kind: "timer"; host: HostId; ip: string }
  | { t: number; seq: number; kind: "redraw" }
  | { t: number; seq: number; kind: "remote"; packet: Packet };

export interface Note {
  t: number;
  text: string;
}

export class Lan {
  now = 0;
  hosts: Record<HostId, Host>;
  frames: Frame[] = [];
  notes: Note[] = [];
  private queue: Ev[] = [];
  private seq = 0;
  private rng: () => number;

  constructor(seed = 826) {
    this.rng = mulberry32(seed);
    this.hosts = {} as Record<HostId, Host>;
    for (const h of HOSTS) this.hosts[h] = { id: h, ips: [...INITIAL_IPS[h]], table: new Map(), reach: 0 };
    this.redraw();
    this.push({ kind: "redraw", t: REDRAW });
  }

  private redraw() {
    // neigh_rand_reach_time: uniform in [base/2, 3 base/2).
    for (const h of HOSTS) this.hosts[h].reach = BASE_REACHABLE / 2 + Math.floor(this.rng() * BASE_REACHABLE);
  }

  private push(ev: Omit<Ev, "seq"> & { t: number }) {
    this.queue.push({ ...(ev as Ev), seq: this.seq++ });
  }

  /** The host's first address; a host left with none solicits from 0.0.0.0. */
  addr(h: HostId): string {
    return this.hosts[h].ips[0] ?? "0.0.0.0";
  }

  ownerOf(ip: string): HostId | null {
    for (const h of HOSTS) if (this.hosts[h].ips.includes(ip)) return h;
    return null;
  }

  private hostByMac(mac: string): HostId | null {
    return HOSTS.find((h) => macOf(h) === mac) ?? null;
  }

  private note(text: string) {
    this.notes.push({ t: this.now, text });
  }

  // ---- Transmission.

  private transmit(from: HostId, dstMac: string, body: Omit<Frame, "t" | "from" | "to" | "dstMac">) {
    const to: HostId | "all" = dstMac === BROADCAST ? "all" : this.hostByMac(dstMac) ?? "all";
    const frame: Frame = { t: this.now, from, to, dstMac, ...body };
    this.frames.push(frame);
    if (dstMac === BROADCAST) {
      for (const h of HOSTS) if (h !== from) this.push({ kind: "deliver", t: this.now + 1, host: h, frame });
    } else {
      const h = this.hostByMac(dstMac);
      if (h && h !== from) this.push({ kind: "deliver", t: this.now + 1, host: h, frame });
    }
  }

  private sendArp(from: HostId, op: 1 | 2, dstMac: string, sha: string, spa: string, tha: string, tpa: string) {
    const text =
      op === 1
        ? spa === tpa
          ? `ARP announce ${spa} is-at ${short(sha)}`
          : `ARP who-has ${tpa} tell ${spa}`
        : `ARP ${spa} is-at ${short(sha)}`;
    this.transmit(from, dstMac, { text, arp: { op, sha, spa, tha, tpa } });
  }

  private solicit(h: Host, e: Entry) {
    // Unresolved: broadcast. Stale (PROBE): unicast to the cached address.
    const dst = e.state === "PROBE" && e.mac ? e.mac : BROADCAST;
    this.sendArp(h.id, 1, dst, macOf(h.id), this.addr(h.id), "00:00:00:00:00:00", e.ip);
    e.probes++;
  }

  private setTimer(h: Host, e: Entry, at: number) {
    e.timer = at;
    this.push({ kind: "timer", t: at, host: h.id, ip: e.ip });
  }

  /** Sends an IP packet from host h, resolving the next hop through its table. */
  sendIp(hid: HostId, p: Packet) {
    const h = this.hosts[hid];
    const hop = onSubnet(p.dst) ? p.dst : ROUTER_IP;
    let e = h.table.get(hop);
    if (!e) {
      e = { ip: hop, mac: null, state: "INCOMPLETE", confirmed: 0, updated: this.now, used: this.now, probes: 0, timer: null, queue: [] };
      h.table.set(hop, e);
    }
    e.used = this.now;
    switch (e.state) {
      case "FAILED":
        e.state = "INCOMPLETE";
        e.mac = null;
        e.probes = 0;
        e.updated = this.now;
      // fall through
      case "INCOMPLETE":
        e.queue.push(p);
        if (e.timer === null) {
          this.solicit(h, e);
          this.setTimer(h, e, this.now + RETRANS);
        }
        return;
      case "STALE":
        e.state = "DELAY";
        e.updated = this.now;
        this.setTimer(h, e, this.now + DELAY_PROBE);
        break;
    }
    this.transmit(hid, e.mac!, { text: `ICMP ${p.kind.replace("-", " ")} ${p.src} > ${p.dst}`, ip: p });
  }

  /** neigh_update: a new link-layer address and state from an ARP packet. */
  private update(h: Host, e: Entry, mac: string, state: "REACHABLE" | "STALE", override: boolean) {
    const old = e.state;
    const valid = old !== "INCOMPLETE" && old !== "FAILED";
    let next: State = state;
    if (valid) {
      if (mac !== e.mac && !override) {
        this.note(`${h.id} keeps ${e.ip} at ${short(e.mac!)}: a different address arrived within the 1 s lock time.`);
        return;
      }
      if (mac === e.mac && state === "STALE") next = old;
    }
    const changed = mac !== e.mac;
    if (changed && valid) this.note(`${h.id} now maps ${e.ip} to ${short(mac)} (was ${short(e.mac!)}).`);
    if (changed || next !== old) e.updated = this.now;
    e.mac = mac;
    e.state = next;
    if (next === "REACHABLE") {
      e.confirmed = this.now;
      this.setTimer(h, e, this.now + h.reach);
    } else if (next === "STALE") e.timer = null;
    if (!valid) {
      e.probes = 0;
      const q = e.queue;
      e.queue = [];
      for (const p of q) this.transmit(h.id, mac, { text: `ICMP ${p.kind.replace("-", " ")} ${p.src} > ${p.dst}`, ip: p });
    }
  }

  // ---- Reception.

  private receive(hid: HostId, f: Frame) {
    const h = this.hosts[hid];
    if (f.arp) {
      const a = f.arp;
      if (h.ips.includes(a.spa)) return; // our own address claimed elsewhere: not modelled
      const forMe = h.ips.includes(a.tpa);
      const unicast = f.dstMac === macOf(hid);
      if (a.spa === "0.0.0.0") {
        // An RFC 5227 probe: answered, never learned from.
        if (a.op === 1 && forMe) this.sendArp(hid, 2, a.sha, macOf(hid), a.tpa, a.sha, a.spa);
        return;
      }
      if (a.op === 1 && forMe && a.spa !== a.tpa) {
        // neigh_event_ns: learn (or refresh) the requester as STALE, then answer.
        let e = h.table.get(a.spa);
        if (!e) {
          e = { ip: a.spa, mac: null, state: "INCOMPLETE", confirmed: 0, updated: this.now, used: 0, probes: 0, timer: null, queue: [] };
          h.table.set(a.spa, e);
        }
        this.update(h, e, a.sha, "STALE", true);
        this.sendArp(hid, 2, a.sha, macOf(hid), a.tpa, a.sha, a.spa);
        return;
      }
      const e = h.table.get(a.spa);
      if (!e) return; // arp_accept = 0: no entry is created
      const garp = a.spa === a.tpa;
      const override = garp || this.now > e.updated + LOCKTIME; // time_after(now, updated + locktime)
      this.update(h, e, a.sha, a.op === 2 && unicast ? "REACHABLE" : "STALE", override);
      return;
    }
    const p = f.ip!;
    if (h.ips.includes(p.dst)) {
      if (p.kind === "echo-request") this.sendIp(hid, { src: p.dst, dst: p.src, kind: "echo-reply" });
      else this.note(`${hid} receives the echo reply from ${p.src}.`);
      return;
    }
    if (hid === "R") {
      if (onSubnet(p.dst)) this.sendIp("R", p);
      else if (p.kind === "echo-request") this.push({ kind: "remote", t: this.now + REMOTE_RTT, packet: { src: p.dst, dst: p.src, kind: "echo-reply" } });
      return;
    }
    this.note(`${hid} receives ${p.src}'s packet for ${p.dst}, which is not its address, and drops it.`);
  }

  // ---- Timers (neigh_timer_handler).

  private timer(hid: HostId, ip: string, t: number) {
    const h = this.hosts[hid];
    const e = h.table.get(ip);
    if (!e || e.timer !== t) return;
    e.timer = null;
    if (e.state === "REACHABLE") {
      if (this.now < e.confirmed + h.reach) this.setTimer(h, e, e.confirmed + h.reach);
      else if (this.now < e.used + DELAY_PROBE) {
        e.state = "DELAY";
        e.updated = this.now;
        this.setTimer(h, e, this.now + DELAY_PROBE);
      } else {
        e.state = "STALE";
        e.updated = this.now;
      }
    } else if (e.state === "DELAY") {
      if (this.now < e.confirmed + DELAY_PROBE) {
        e.state = "REACHABLE";
        e.updated = this.now;
        this.setTimer(h, e, e.confirmed + h.reach);
      } else {
        e.state = "PROBE";
        e.updated = this.now;
        e.probes = 0;
        this.solicit(h, e);
        this.setTimer(h, e, this.now + RETRANS);
      }
    } else if (e.state === "PROBE" || e.state === "INCOMPLETE") {
      const max = e.state === "PROBE" ? UCAST_PROBES : MCAST_PROBES;
      if (e.probes >= max) {
        if (e.queue.length) this.note(`${hid} gives up on ${ip} and drops ${e.queue.length} queued packet${e.queue.length > 1 ? "s" : ""}.`);
        e.state = "FAILED";
        e.updated = this.now;
        e.queue = [];
      } else {
        this.solicit(h, e);
        this.setTimer(h, e, this.now + RETRANS);
      }
    }
  }

  /** Runs every event before time `until`, then sets the clock to it. */
  run(until: number) {
    for (;;) {
      let best = -1;
      for (let i = 0; i < this.queue.length; i++) {
        const q = this.queue[i];
        if (q.t >= until) continue;
        if (best < 0 || q.t < this.queue[best].t || (q.t === this.queue[best].t && q.seq < this.queue[best].seq)) best = i;
      }
      if (best < 0) break;
      const ev = this.queue.splice(best, 1)[0];
      this.now = ev.t;
      if (ev.kind === "deliver") this.receive(ev.host, ev.frame);
      else if (ev.kind === "timer") this.timer(ev.host, ev.ip, ev.t);
      else if (ev.kind === "redraw") {
        this.redraw();
        this.push({ kind: "redraw", t: ev.t + REDRAW });
      } else this.sendIp("R", ev.packet);
    }
    this.now = until;
  }

  // ---- Commands.

  /** Runs one console command; returns an error message or null. Each command but wait takes one second. */
  command(line: string): string | null {
    const w = line.trim().split(/\s+/).filter(Boolean);
    if (!w.length) return "Type a command.";
    const host = (s: string | undefined): HostId | null => {
      const u = (s ?? "").toUpperCase();
      return (HOSTS as readonly string[]).includes(u) ? (u as HostId) : null;
    };
    const ipOf = (s: string | undefined): string | null => {
      if (!s) return null;
      const h = host(s);
      if (h) return this.hosts[h].ips[0] ?? null;
      return /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(s) && s.split(".").every((x) => Number(x) <= 255) ? s : null;
    };
    const verb = w[0].toLowerCase();
    if (verb === "wait") {
      const s = Number(w[1]);
      if (!Number.isFinite(s) || s <= 0 || s > 3600) return "wait takes a number of seconds from 1 to 3600.";
      this.run(this.now + Math.round(s * 1000));
      return null;
    }
    if (verb === "move") {
      const ip = ipOf(w[1]);
      const to = host(w[3]);
      if (!ip || !onSubnet(ip) || w[2]?.toLowerCase() !== "to" || !to) return "Usage: move 10.0.0.9 to B";
      for (const h of HOSTS) this.hosts[h].ips = this.hosts[h].ips.filter((x) => x !== ip);
      this.hosts[to].ips.push(ip);
      this.note(`${ip} now belongs to ${to}; no packet announces the move.`);
      this.run(this.now + 1000);
      return null;
    }
    const h = host(w[0]);
    if (!h) return `Unknown host or command "${w[0]}". Hosts are A, B, C, R (router) and M.`;
    const op = (w[1] ?? "").toLowerCase();
    if (op === "ping") {
      const dst = ipOf(w[2]);
      if (!dst) return "Usage: A ping C, or A ping 10.0.0.9, or A ping 198.51.100.7";
      if (this.hosts[h].ips.includes(dst)) return `${dst} is ${h}'s own address.`;
      if (!this.hosts[h].ips.length) return `${h} has no address left to send from.`;
      this.sendIp(h, { src: this.hosts[h].ips[0], dst, kind: "echo-request" });
    } else if (op === "reply") {
      // M reply 10.0.0.1 is-at M [to A]
      const ip = ipOf(w[2]);
      const owner = host(w[4]);
      const target = w[5]?.toLowerCase() === "to" ? host(w[6]) : null;
      if (!ip || w[3]?.toLowerCase() !== "is-at" || !owner || (w.length > 5 && !target)) return "Usage: M reply 10.0.0.1 is-at M, optionally followed by to A";
      const dstMac = target ? macOf(target) : BROADCAST;
      this.sendArp(h, 2, dstMac, macOf(owner), ip, target ? macOf(target) : BROADCAST, target ? this.addr(target) : ip);
    } else if (op === "garp") {
      const ip = w[2] ? ipOf(w[2]) : this.hosts[h].ips[0];
      if (!ip) return "Usage: B garp, or B garp 10.0.0.9";
      this.sendArp(h, 1, BROADCAST, macOf(h), ip, "00:00:00:00:00:00", ip);
    } else if (op === "flush") {
      this.hosts[h].table.clear();
      this.note(`${h}'s neighbor table is flushed.`);
    } else return `Unknown command "${op}". Try ping, reply, garp, flush, wait or move.`;
    this.run(this.now + 1000);
    return null;
  }

  /** The table of one host, sorted by address. */
  table(h: HostId): Entry[] {
    return [...this.hosts[h].table.values()].sort((a, b) => ipKey(a.ip) - ipKey(b.ip));
  }
}

const ipKey = (ip: string) => ip.split(".").reduce((s, x) => s * 256 + Number(x), 0);
export const short = (mac: string): string => (mac === BROADCAST ? "ff:ff" : `…${mac.slice(-5)}`);

/** Runs a script of commands separated by ";" or newlines. */
export function runScript(script: string, seed?: number): { lan: Lan; errors: string[] } {
  const lan = new Lan(seed);
  const errors: string[] = [];
  for (const line of script.split(/[;\n]/).map((s) => s.trim()).filter(Boolean)) {
    const err = lan.command(line);
    if (err) errors.push(`${line}: ${err}`);
  }
  return { lan, errors };
}
