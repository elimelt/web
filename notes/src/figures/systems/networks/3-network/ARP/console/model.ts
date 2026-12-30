// One Ethernet segment of four hosts, each running Linux's neighbor state
// machine (net/core/neighbour.c, net/ipv4/arp.c) at the arp_tbl defaults:
// base_reachable_time 30 s, drawn per entry into [15, 45) s and redrawn every
// 300 s; 5 s before a used entry is probed; 1 s between probes; 3 broadcast
// requests for an unknown address, 3 unicast probes for a stale one; a 1 s
// lock time; arp_accept 0, so an unsolicited packet refreshes an entry it
// already holds but creates none. Time is in milliseconds; a frame lands 1 ms
// after it is sent, and a reply from beyond the router 20 ms after.
//
// The same command scripts were played on real Linux hosts in network
// namespaces, with ageing off (ARP-experiments/replay.py) and at the defaults
// in real time (clock.py). model.test.ts checks this against both recordings.

export const HOSTS = ["laptop", "printer", "router", "stranger"] as const;
export type Host = (typeof HOSTS)[number];
export const IP: Record<Host, string> = { laptop: "10.0.0.2", printer: "10.0.0.9", router: "10.0.0.1", stranger: "10.0.0.66" };
const OCTET: Record<Host, string> = { laptop: "02", printer: "09", router: "01", stranger: "66" };
export const mac = (h: Host): string => `02:00:00:00:00:${OCTET[h]}`;
export const FAR = "198.51.100.7"; // a server beyond the router, off this segment
const NOBODY = "00:00:00:00:00:00"; // a target card left blank
export const BROADCAST = "ff:ff:ff:ff:ff:ff";
export const ROUTER_IP = IP.router;

export const BASE_REACHABLE = 30000;
export const DELAY_PROBE = 5000;
export const RETRANS = 1000;
export const MCAST_PROBES = 3;
export const UCAST_PROBES = 3;
export const LOCKTIME = 1000;
export const REDRAW = 300000;
export const REMOTE_RTT = 20;

export type NudState = "INCOMPLETE" | "REACHABLE" | "STALE" | "DELAY" | "PROBE" | "FAILED";
const onSegment = (ip: string): boolean => /^10\.0\.0\.\d+$/.test(ip);

export interface Entry {
  ip: string;
  mac: string | null;
  state: NudState;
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
  kind: "ping" | "pong";
}

export interface Frame {
  t: number;
  from: Host;
  to: Host | "all";
  dstMac: string;
  text: string;
  arp?: { op: 1 | 2; sha: string; spa: string; tha: string; tpa: string };
  ip?: Packet;
}

interface Node {
  id: Host;
  on: boolean;
  ip: string;
  table: Map<string, Entry>;
  reach: number;
}

export interface Note {
  t: number;
  text: string;
}

type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;

type Ev =
  | { t: number; seq: number; kind: "deliver"; host: Host; frame: Frame }
  | { t: number; seq: number; kind: "timer"; host: Host; ip: string }
  | { t: number; seq: number; kind: "redraw" }
  | { t: number; seq: number; kind: "remote"; packet: Packet };

// A small deterministic generator for the per-entry reachable time, so the
// figure draws the same timers every time it is built.
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Segment {
  now = 0;
  nodes: Record<Host, Node>;
  frames: Frame[] = [];
  notes: Note[] = [];
  /** Frames and notes in the order they happened. */
  log: (Frame | Note)[] = [];
  private queue: Ev[] = [];
  private seq = 0;
  private rand: () => number;
  /** When false, entries never age: used to match the recorded Linux runs. */
  readonly ages: boolean;
  /** Milliseconds one line takes: past the 1 s lock time, so that lines don't race by accident. */
  gap = 2000;
  /** The recorded runs also stretched the delay-before-probe out of the way. */
  private get delayProbe() {
    return this.ages ? DELAY_PROBE : 36e8;
  }

  constructor(seed = 826, ages = true) {
    this.ages = ages;
    this.rand = rng(seed);
    this.nodes = {} as Record<Host, Node>;
    for (const h of HOSTS) this.nodes[h] = { id: h, on: true, ip: IP[h], table: new Map(), reach: 0 };
    this.reachable();
    if (ages) this.at({ kind: "redraw", t: REDRAW });
  }

  private reachable() {
    // neigh_rand_reach_time: uniform in [base/2, 3 base/2).
    const r = this.ages ? () => BASE_REACHABLE / 2 + Math.floor(this.rand() * BASE_REACHABLE) : () => 36e8;
    for (const h of HOSTS) this.nodes[h].reach = r();
  }

  private at(ev: DistributiveOmit<Ev, "seq">) {
    this.queue.push({ ...ev, seq: this.seq++ } as Ev);
  }

  owner(ip: string): Host | null {
    return HOSTS.find((h) => IP[h] === ip) ?? null;
  }

  private byMac(m: string): Host | null {
    return HOSTS.find((h) => mac(h) === m) ?? null;
  }

  private note(text: string) {
    const note: Note = { t: this.now, text };
    this.notes.push(note);
    this.log.push(note);
  }

  // ---- Sending frames.

  private transmit(from: Host, dstMac: string, body: Omit<Frame, "t" | "from" | "to" | "dstMac">) {
    const to: Host | "all" = dstMac === BROADCAST ? "all" : this.byMac(dstMac) ?? "all";
    const frame: Frame = { t: this.now, from, to, dstMac, ...body };
    this.frames.push(frame);
    this.log.push(frame);
    const land = this.now + 1;
    if (dstMac === BROADCAST) for (const h of HOSTS) h !== from && this.at({ kind: "deliver", t: land, host: h, frame });
    else if (to !== "all" && to !== from) this.at({ kind: "deliver", t: land, host: to, frame });
  }

  private arp(from: Host, op: 1 | 2, dstMac: string, sha: string, spa: string, tpa: string, tha = NOBODY) {
    const text = op === 1 ? (spa === tpa ? `announce ${spa}` : `who has ${tpa}? tell ${spa}`) : `${spa} is at ${dash(sha)}`;
    this.transmit(from, dstMac, { text, arp: { op, sha, spa, tha, tpa } });
  }

  private solicit(n: Node, e: Entry) {
    const dst = e.state === "PROBE" && e.mac ? e.mac : BROADCAST; // stale entries are probed unicast
    this.arp(n.id, 1, dst, mac(n.id), n.ip, e.ip);
    e.probes++;
  }

  private timerAt(n: Node, e: Entry, at: number) {
    e.timer = at;
    this.at({ kind: "timer", t: at, host: n.id, ip: e.ip });
  }

  /** The host sends an IP packet, resolving the next hop through its table. */
  sendIp(hid: Host, p: Packet) {
    const n = this.nodes[hid];
    const hop = onSegment(p.dst) ? p.dst : ROUTER_IP;
    let e = n.table.get(hop);
    if (!e) {
      e = { ip: hop, mac: null, state: "INCOMPLETE", confirmed: 0, updated: this.now, used: this.now, probes: 0, timer: null, queue: [] };
      n.table.set(hop, e);
    }
    e.used = this.now;
    switch (e.state) {
      case "FAILED":
        e.state = "INCOMPLETE";
        e.mac = null;
        e.probes = 0;
        e.updated = this.now;
      // falls through
      case "INCOMPLETE":
        e.queue.push(p);
        if (e.timer === null) {
          this.solicit(n, e);
          this.timerAt(n, e, this.now + RETRANS);
        }
        return;
      case "STALE":
        e.state = "DELAY";
        e.updated = this.now;
        this.timerAt(n, e, this.now + this.delayProbe);
        break;
    }
    this.transmit(hid, e.mac!, { text: `${p.kind} ${p.src} \u2192 ${p.dst}`, ip: p });
  }

  /** neigh_update: a link-layer address and state learned from an ARP packet. */
  private update(n: Node, e: Entry, m: string, state: "REACHABLE" | "STALE", override: boolean) {
    const old = e.state;
    const valid = old !== "INCOMPLETE" && old !== "FAILED";
    let next: NudState = state;
    if (valid) {
      if (m !== e.mac && !override) {
        this.note(`${n.id} keeps ${e.ip} at ${dash(e.mac!)}: a different card arrived within a second of the last change.`);
        return;
      }
      if (m === e.mac && state === "STALE") next = old; // an unchanged address does not disturb a settled entry
    }
    const changed = m !== e.mac;
    if (changed && valid) this.note(`${n.id} now maps ${e.ip} to ${dash(m)} (was ${dash(e.mac!)}).`);
    if (changed || next !== old) e.updated = this.now;
    e.mac = m;
    e.state = next;
    if (next === "REACHABLE") {
      e.confirmed = this.now;
      this.timerAt(n, e, this.now + n.reach);
    } else if (next === "STALE") e.timer = null;
    if (!valid) {
      e.probes = 0;
      const q = e.queue;
      e.queue = [];
      for (const p of q) this.transmit(n.id, m, { text: `${p.kind} ${p.src} \u2192 ${p.dst}`, ip: p });
    }
  }

  // ---- Receiving frames.

  private receive(hid: Host, f: Frame) {
    const n = this.nodes[hid];
    if (!n.on) return;
    if (f.arp) {
      const a = f.arp;
      if (a.spa === n.ip) return; // our own address, claimed by someone else: Linux stores nothing for it
      const forMe = a.tpa === n.ip;
      const unicast = f.dstMac === mac(hid);
      if (a.op === 1 && forMe && a.spa !== a.tpa) {
        // neigh_event_ns: a request for us teaches us the requester (STALE), then we answer.
        let e = n.table.get(a.spa);
        if (!e) {
          e = { ip: a.spa, mac: null, state: "INCOMPLETE", confirmed: 0, updated: this.now, used: 0, probes: 0, timer: null, queue: [] };
          n.table.set(a.spa, e);
        }
        this.update(n, e, a.sha, "STALE", true);
        this.arp(hid, 2, a.sha, mac(hid), a.tpa, a.spa, a.sha);
        return;
      }
      const e = n.table.get(a.spa);
      if (!e) return; // arp_accept 0: an unsolicited packet creates no entry
      // arp_is_garp: a reply also has to name its own card as the target.
      const garp = a.spa === a.tpa && (a.op === 1 || a.tha === a.sha);
      const override = garp || this.now > e.updated + LOCKTIME; // time_after(now, updated + locktime)
      this.update(n, e, a.sha, a.op === 2 && unicast ? "REACHABLE" : "STALE", override);
      return;
    }
    const p = f.ip!;
    if (p.dst === n.ip) {
      if (p.kind === "ping") this.sendIp(hid, { src: p.dst, dst: p.src, kind: "pong" });
      else this.note(`${hid} receives the reply from ${p.src}.`);
      return;
    }
    if (hid === "router") {
      if (onSegment(p.dst)) this.sendIp("router", p);
      else if (p.kind === "ping") this.at({ kind: "remote", t: this.now + REMOTE_RTT, packet: { src: p.dst, dst: p.src, kind: "pong" } });
      return;
    }
    this.note(`${hid} receives the packet for ${p.dst} and drops it.`);
  }

  // ---- Timers (neigh_timer_handler).

  private fire(hid: Host, ip: string, t: number) {
    const n = this.nodes[hid];
    const e = n.table.get(ip);
    if (!e || e.timer !== t) return;
    e.timer = null;
    if (e.state === "REACHABLE") {
      if (this.now < e.confirmed + n.reach) this.timerAt(n, e, e.confirmed + n.reach);
      else if (this.now < e.used + this.delayProbe) {
        e.state = "DELAY";
        e.updated = this.now;
        this.timerAt(n, e, this.now + this.delayProbe);
      } else {
        e.state = "STALE";
        e.updated = this.now;
      }
    } else if (e.state === "DELAY") {
      if (this.now < e.confirmed + this.delayProbe) {
        e.state = "REACHABLE";
        e.updated = this.now;
        this.timerAt(n, e, e.confirmed + n.reach);
      } else {
        e.state = "PROBE";
        e.updated = this.now;
        e.probes = 0;
        this.solicit(n, e);
        this.timerAt(n, e, this.now + RETRANS);
      }
    } else if (e.state === "PROBE" || e.state === "INCOMPLETE") {
      const max = e.state === "PROBE" ? UCAST_PROBES : MCAST_PROBES;
      if (e.probes >= max) {
        if (e.queue.length) this.note(`${hid} marks ${ip} as failed and drops ${e.queue.length} queued packet${e.queue.length > 1 ? "s" : ""}.`);
        else this.note(`${hid} marks ${ip} as failed: no answer from its card.`);
        e.state = "FAILED";
        e.mac = null; // still in memory, but no longer shown or used
        e.updated = this.now;
        e.queue = [];
      } else {
        this.solicit(n, e);
        this.timerAt(n, e, this.now + RETRANS);
      }
    }
  }

  /** Runs every event before `until`, then moves the clock to it. */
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
      else if (ev.kind === "timer") this.fire(ev.host, ev.ip, ev.t);
      else if (ev.kind === "remote") this.nodes.router.on && this.sendIp("router", ev.packet);
      else {
        this.reachable();
        this.at({ kind: "redraw", t: ev.t + REDRAW });
      }
    }
    this.now = until;
  }

  // ---- Commands.

  /** Runs one console line; returns an error message, or null. Lines joined by "&" start at the same moment. */
  command(line: string): string | null {
    const parts = line.split("&").map((p) => p.trim());
    for (const part of parts) {
      const err = this.start(part);
      if (err) return err;
    }
    if (!/^wait\b/i.test(parts[0])) this.run(this.now + this.gap);
    return null;
  }

  private start(line: string): string | null {
    const w = line.split(/\s+/).filter(Boolean);
    if (!w.length) return "Type a command.";
    const host = (s: string | undefined): Host | null => (HOSTS as readonly string[]).includes(s ?? "") ? (s as Host) : null;
    const ip = (s: string | undefined): string | null => {
      if (!s) return null;
      if (s === "far") return FAR;
      const h = host(s);
      if (h) return IP[h];
      return /^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s.split(".").every((x) => +x <= 255) ? s : null;
    };
    if (w[0].toLowerCase() === "wait") {
      const s = Number(w[1]);
      if (!Number.isFinite(s) || s <= 0 || s > 3600) return "wait takes a number of seconds, up to 3600.";
      this.run(this.now + Math.round(s * 1000));
      return null;
    }
    const h = host(w[0]);
    if (!h) return `No host "${w[0]}". The hosts are laptop, printer, router and stranger.`;
    const n = this.nodes[h];
    const op = (w[1] ?? "").toLowerCase();
    if (op === "on" || op === "off") {
      n.on = op === "on";
      n.table.clear();
      this.note(`${h} is ${op}.`);
      return null;
    }
    if (!n.on) return `The ${h} is off. Try: ${h} on.`;
    if (op === "ping") {
      const dst = ip(w[2]);
      if (!dst) return `Try: laptop ping printer, or laptop ping ${FAR}.`;
      if (dst === n.ip) return `${dst} is the ${h}'s own address.`;
      if (h === "router" && !onSegment(dst)) return `The router reaches ${dst} through its other card, so nothing crosses this link.`;
      this.sendIp(h, { src: n.ip, dst, kind: "ping" });
    } else if (op === "reply") {
      // stranger reply 10.0.0.1 is-at stranger [to laptop]
      const claim = ip(w[2]);
      const owner = host(w[4]);
      const to = w[5]?.toLowerCase() === "to" ? host(w[6]) : null;
      if (!claim || w[3]?.toLowerCase() !== "is-at" || !owner || (w.length > 5 && !to)) return "Try: stranger reply 10.0.0.1 is-at stranger to laptop. Without the last two words it is broadcast.";
      this.arp(h, 2, to ? mac(to) : BROADCAST, mac(owner), claim, to ? IP[to] : claim, to ? mac(to) : NOBODY);
      // An unasked reply adds no row. Say so, or the line seems to have done nothing.
      const deaf = (x: Host) => !this.nodes[x].table.has(claim);
      if (to ? deaf(to) : HOSTS.every((x) => x === h || deaf(x)))
        this.note(`${to ? `${to} has no` : "no table has a"} row for ${claim}, and an unrequested reply adds none.`);
    } else if (op === "ask") {
      // stranger ask printer [claiming 10.0.0.1]: a request whose sender fields teach the receiver
      const target = ip(w[2]);
      const claim = w.length > 3 ? (w[3].toLowerCase() === "claiming" ? ip(w[4]) : null) : n.ip;
      if (!target || !claim) return "Try: stranger ask printer claiming 10.0.0.1.";
      this.arp(h, 1, BROADCAST, mac(h), claim, target);
    } else if (op === "forget") {
      n.table.clear();
      this.note(`${h} empties its table.`);
    } else return `No command "${op}". Try ping, reply, ask, forget, off, on or wait.`;
    return null;
  }

  /** One host's table, by address. */
  table(h: Host): Entry[] {
    return [...this.nodes[h].table.values()].sort((a, b) => key(a.ip) - key(b.ip));
  }
}

const key = (ip: string) => ip.split(".").reduce((s, x) => s * 256 + +x, 0);
export const dash = (m: string): string => (m === BROADCAST ? "ff:ff" : `\u2026${m.slice(-5)}`);

/** Runs a script of lines separated by ";" or newlines, for the build and tests. */
export function play(script: string, seed = 826, ages = true): Segment {
  const seg = new Segment(seed, ages);
  for (const line of script.split(/[;\n]/).map((s) => s.trim()).filter(Boolean)) seg.command(line);
  return seg;
}
