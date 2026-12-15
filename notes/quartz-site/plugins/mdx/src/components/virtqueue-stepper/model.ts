// Simulation of the virtio split-ring protocol between a guest driver and a
// host device thread (vhost-style), with and without VIRTIO_F_EVENT_IDX.
//
// Source: OASIS VIRTIO 1.2, section 2.7 "Split Virtqueues".
//
// Spec rules implemented:
// - Layout (2.7.5, 2.7.6, 2.7.8): a descriptor table of QSIZE entries; an
//   available ring {flags, idx, ring[QSIZE], used_event}; a used ring
//   {flags, idx, ring[QSIZE] of {id, len}, avail_event}. idx fields are free
//   running 16-bit counters; slot = idx mod QSIZE.
// - Supplying buffers (2.7.13): the driver writes each head into
//   ring[avail.idx mod QSIZE], publishes avail.idx once for the whole batch,
//   then (after a barrier) decides whether to notify.
// - Available buffer notification suppression (2.7.10). Without EVENT_IDX
//   the driver kicks iff used.flags has VIRTQ_USED_F_NO_NOTIFY clear and
//   ignores avail_event. With EVENT_IDX it ignores used.flags and kicks iff
//   the batch moved avail.idx across avail_event, i.e.
//   vring_need_event(avail_event, new_idx, old_idx).
// - Used buffer notification suppression (2.7.7). Without EVENT_IDX the
//   device interrupts iff avail.flags has VIRTQ_AVAIL_F_NO_INTERRUPT clear and
//   ignores used_event. With EVENT_IDX it ignores avail.flags and interrupts
//   iff the used entry it wrote went to used.idx == used_event, i.e.
//   vring_need_event(used_event, new_idx, old_idx).
// - Receiving used buffers (2.7.14): the driver's handler disables
//   interrupts, takes every used entry, re-enables (flags: clear
//   NO_INTERRUPT; EVENT_IDX: used_event = last_used_idx), and re-checks
//   used.idx so an entry that landed meanwhile is not left behind.
// - The device side mirrors Linux vhost: woken by a kick it disables kicks
//   (flags: set NO_NOTIFY; EVENT_IDX: nothing, since avail_event already lies
//   behind the driver), keeps polling the available ring, and when it finds
//   it empty re-enables kicks (flags: clear NO_NOTIFY; EVENT_IDX:
//   avail_event = last_avail_idx), re-checks once, and only then goes idle.
//
// Simplifications:
// - Time is discrete. Each tick runs three phases in a fixed order: the
//   device thread, the driver's interrupt handler, the driver's submit path.
//   Phases are atomic, so the memory barriers the spec requires hold
//   trivially and the re-checks never find anything; they are kept because
//   they are what makes the real protocol race-free.
// - The device serves one request per tick, in order. Every request is one
//   device-writable descriptor (no chains, no indirect descriptors), so the
//   used entry's len is a fixed REQ_BYTES.
// - A kick reaches the device thread KICK_LATENCY ticks after the trapped
//   write (the exit plus the thread's wake-up); an interrupt reaches the
//   driver's handler IRQ_LATENCY ticks after the device signals it. Every
//   kick and every interrupt signal is counted, including ones that arrive
//   while the other side is already awake.
// - The driver takes the lowest-numbered free descriptor. Requests that find
//   no free descriptor wait in a backlog and go out on a later tick.
// - Batches arrive on a seeded schedule whose mean rate is LOAD requests per
//   tick whatever the batch size, so presets differ only in burstiness.

import { mulberry32 } from "../../shared/random";

export const QSIZE = 8;
export const KICK_LATENCY = 2;
export const IRQ_LATENCY = 1;
export const LOAD = 0.7;
export const REQ_BYTES = 512;
export const MAX_TICKS = 120;
export const BUILD_TICK = 40;
export const VIRTQ_USED_F_NO_NOTIFY = 1;
export const VIRTQ_AVAIL_F_NO_INTERRUPT = 1;

export const u16 = (x: number): number => x & 0xffff;

/** The spec's helper: true iff event_idx lies in [old_idx, new_idx) modulo 2^16. */
export function vringNeedEvent(eventIdx: number, newIdx: number, oldIdx: number): boolean {
  return u16(newIdx - eventIdx - 1) < u16(newIdx - oldIdx);
}

export interface Config {
  eventIdx: boolean;
  batch: number;
  seed?: number;
  /** Stop generating batches after this many requests (default: never). */
  requests?: number;
  /** Starting value of every 16-bit index, to exercise wraparound. */
  startIdx?: number;
  /** Ablation for tests: the device goes idle without re-enabling kicks. */
  skipReenable?: boolean;
}

export interface UsedElem {
  id: number;
  len: number;
}

export interface State {
  tick: number;
  /** Request number held by each descriptor, or null when free. */
  desc: (number | null)[];
  avail: { flags: number; idx: number; ring: (number | null)[]; usedEvent: number };
  used: { flags: number; idx: number; ring: (UsedElem | null)[]; availEvent: number };
  driver: { lastUsed: number; backlog: number[]; nextReq: number };
  device: { lastAvail: number; running: boolean };
  /** Tick at which an in-flight kick or interrupt arrives, or -1. */
  kickArrives: number;
  irqArrives: number;
  generated: number;
  added: number;
  completed: number;
  kicks: number;
  interrupts: number;
  /** What happened this tick, for the timeline and the explanation. */
  ev: {
    added: number;
    kicked: boolean;
    kickSuppressed: boolean;
    woke: boolean;
    served: number | null;
    irq: boolean;
    irqSuppressed: boolean;
    took: number;
    idled: boolean;
    text: string[];
  };
  /** Request numbers completed this tick (tests check each appears once). */
  done: number[];
}

/** Ticks at which a batch arrives: seeded gaps with mean batch / LOAD. */
export function schedule(batch: number, seed: number, ticks: number): Set<number> {
  const rnd = mulberry32(seed * 7919 + batch);
  const mean = batch / LOAD;
  const out = new Set<number>();
  let t = 1;
  while (t <= ticks) {
    out.add(t);
    t += Math.max(1, Math.round(mean * (0.4 + 1.2 * rnd())));
  }
  return out;
}

export function initial(cfg: Config): State {
  const s0 = u16(cfg.startIdx ?? 0);
  return {
    tick: 0,
    desc: Array(QSIZE).fill(null),
    avail: { flags: 0, idx: s0, ring: Array(QSIZE).fill(null), usedEvent: s0 },
    used: { flags: 0, idx: s0, ring: Array(QSIZE).fill(null), availEvent: s0 },
    driver: { lastUsed: s0, backlog: [], nextReq: 0 },
    device: { lastAvail: s0, running: false },
    kickArrives: -1,
    irqArrives: -1,
    generated: 0,
    added: 0,
    completed: 0,
    kicks: 0,
    interrupts: 0,
    ev: { added: 0, kicked: false, kickSuppressed: false, woke: false, served: null, irq: false, irqSuppressed: false, took: 0, idled: false, text: [] },
    done: [],
  };
}

function clone(s: State): State {
  return {
    ...s,
    desc: [...s.desc],
    avail: { ...s.avail, ring: [...s.avail.ring] },
    used: { ...s.used, ring: s.used.ring.map((e) => (e ? { ...e } : null)) },
    driver: { ...s.driver, backlog: [...s.driver.backlog] },
    device: { ...s.device },
    ev: { added: 0, kicked: false, kickSuppressed: false, woke: false, served: null, irq: false, irqSuppressed: false, took: 0, idled: false, text: [] },
    done: [],
  };
}

/** Advances one tick. `arrivals` is the batch schedule. */
export function step(prev: State, cfg: Config, arrivals: Set<number>): State {
  const s = clone(prev);
  const t = (s.tick = prev.tick + 1);
  const ev = s.ev;
  const ei = cfg.eventIdx;

  // Phase 1: the device thread.
  if (s.kickArrives >= 0 && s.kickArrives <= t) {
    s.kickArrives = -1;
    if (!s.device.running) {
      s.device.running = true;
      ev.woke = true;
      // Disable kicks while polling. With EVENT_IDX there is nothing to write:
      // avail_event already lies behind avail.idx, so the driver's next
      // vring_need_event is false until the device moves it.
      if (!ei) s.used.flags |= VIRTQ_USED_F_NO_NOTIFY;
      ev.text.push(ei ? "Kick arrives; the device thread wakes." : "Kick arrives; the device thread wakes and sets NO_NOTIFY.");
    }
  }
  if (s.device.running) {
    if (s.device.lastAvail !== s.avail.idx) {
      const head = s.avail.ring[s.device.lastAvail % QSIZE] as number;
      s.device.lastAvail = u16(s.device.lastAvail + 1);
      const old = s.used.idx;
      s.used.ring[old % QSIZE] = { id: head, len: REQ_BYTES };
      s.used.idx = u16(old + 1);
      ev.served = head;
      const notify = ei ? vringNeedEvent(s.avail.usedEvent, s.used.idx, old) : (s.avail.flags & VIRTQ_AVAIL_F_NO_INTERRUPT) === 0;
      if (notify) {
        s.interrupts++;
        ev.irq = true;
        if (s.irqArrives < 0) s.irqArrives = t + IRQ_LATENCY;
      } else ev.irqSuppressed = true;
      const why = ei
        ? notify
          ? `it wrote slot used_event = ${s.avail.usedEvent}, so it interrupts`
          : `used_event = ${s.avail.usedEvent} is not this slot, no interrupt`
        : notify
          ? "NO_INTERRUPT is clear, so it interrupts"
          : "NO_INTERRUPT is set, no interrupt";
      ev.text.push(`Device serves descriptor ${head}: used.idx ${old} to ${s.used.idx}; ${why}.`);
    } else if (!cfg.skipReenable) {
      // Ring empty: re-enable kicks, then re-check before sleeping.
      if (ei) s.used.availEvent = s.device.lastAvail;
      else s.used.flags &= ~VIRTQ_USED_F_NO_NOTIFY;
      if (s.device.lastAvail !== s.avail.idx) {
        if (!ei) s.used.flags |= VIRTQ_USED_F_NO_NOTIFY;
      } else {
        s.device.running = false;
        ev.idled = true;
        ev.text.push(ei ? `Avail ring empty: device sets avail_event = ${s.used.availEvent}, re-checks, and sleeps.` : "Avail ring empty: device clears NO_NOTIFY, re-checks, and sleeps.");
      }
    } else {
      s.device.running = false;
      ev.idled = true;
      ev.text.push("Avail ring empty: device sleeps without re-enabling kicks.");
    }
  }

  // Phase 2: the driver's interrupt handler.
  if (s.irqArrives >= 0 && s.irqArrives <= t) {
    s.irqArrives = -1;
    for (;;) {
      if (!ei) s.avail.flags |= VIRTQ_AVAIL_F_NO_INTERRUPT;
      while (s.driver.lastUsed !== s.used.idx) {
        const e = s.used.ring[s.driver.lastUsed % QSIZE] as UsedElem;
        const req = s.desc[e.id] as number;
        s.desc[e.id] = null;
        s.done.push(req);
        s.completed++;
        ev.took++;
        s.driver.lastUsed = u16(s.driver.lastUsed + 1);
      }
      if (ei) s.avail.usedEvent = s.driver.lastUsed;
      else s.avail.flags &= ~VIRTQ_AVAIL_F_NO_INTERRUPT;
      // Barrier, then re-check: anything that landed meanwhile is taken now.
      if (s.driver.lastUsed === s.used.idx) break;
    }
    ev.text.push(
      `Interrupt handler takes ${ev.took} used ${ev.took === 1 ? "entry" : "entries"}` +
        (ei ? ` and sets used_event = ${s.avail.usedEvent}.` : " and leaves NO_INTERRUPT clear."),
    );
  }

  // Phase 3: the driver's submit path.
  if (arrivals.has(t) && (cfg.requests === undefined || s.generated < cfg.requests)) {
    const n = cfg.requests === undefined ? cfg.batch : Math.min(cfg.batch, cfg.requests - s.generated);
    for (let i = 0; i < n; i++) s.driver.backlog.push(s.driver.nextReq++);
    s.generated += n;
  }
  if (s.driver.backlog.length) {
    const old = s.avail.idx;
    let idx = old;
    while (s.driver.backlog.length) {
      const d = s.desc.indexOf(null);
      if (d < 0) break;
      s.desc[d] = s.driver.backlog.shift() as number;
      s.avail.ring[idx % QSIZE] = d;
      idx = u16(idx + 1);
    }
    ev.added = u16(idx - old);
    if (ev.added) {
      s.added += ev.added;
      s.avail.idx = idx; // published after a write barrier
      // Barrier, then read the device's suppression state.
      const kick = ei ? vringNeedEvent(s.used.availEvent, idx, old) : (s.used.flags & VIRTQ_USED_F_NO_NOTIFY) === 0;
      const what = `Driver adds ${ev.added}: avail.idx ${old} to ${idx}`;
      if (kick) {
        s.kicks++;
        ev.kicked = true;
        if (s.kickArrives < 0) s.kickArrives = t + KICK_LATENCY;
        ev.text.push(`${what}; ${ei ? `it crossed avail_event = ${s.used.availEvent}` : "NO_NOTIFY is clear"}, so it kicks (a VM exit).`);
      } else {
        ev.kickSuppressed = true;
        ev.text.push(`${what}; ${ei ? `avail_event = ${s.used.availEvent} is behind it` : "NO_NOTIFY is set"}, no kick.`);
      }
    }
  }
  if (!ev.text.length) {
    if (s.kickArrives >= 0) ev.text.push("A kick is on its way; the device thread is not awake yet.");
    else if (s.irqArrives >= 0) ev.text.push("An interrupt is on its way to the driver.");
    else ev.text.push(s.added === s.completed ? "Idle: no requests outstanding." : "Nothing changes this tick.");
  }
  return s;
}

/** Every state from tick 0 to `ticks`. */
export function simulate(cfg: Config, ticks: number = MAX_TICKS): State[] {
  const arrivals = schedule(cfg.batch, cfg.seed ?? 1, ticks);
  const out = [initial(cfg)];
  for (let i = 0; i < ticks; i++) out.push(step(out[i], cfg, arrivals));
  return out;
}

export interface Preset {
  eventIdx: boolean;
  batch: number;
}
export const PRESETS: Record<string, Preset> = {
  flags: { eventIdx: false, batch: 1 },
  eventidx: { eventIdx: true, batch: 4 },
  burst: { eventIdx: true, batch: 8 },
};
export const presetKey = (p: unknown): string => (typeof p === "string" && p in PRESETS ? p : "flags");
