// Page-load model for the HTTP note (systems/networks/5-application/HTTP).
//
// A packet-level, event-driven simulation of one page load: an HTML document,
// then N objects requested once the HTML has arrived, over one bottleneck
// path of rate R and round-trip time RTT (one-way delay d = RTT/2 each way).
// Every TCP connection starts with a 10-segment window that grows by one
// segment per ACK (slow start, no loss, one ACK per segment). Server responses
// share one first-in, first-out downstream link; client-to-server packets
// (SYN, requests, ACKs) take d and occupy no link time. Processing time at
// both ends is zero.
//
//   h10  a new connection per request (HTTP/1.0), at most k at once
//   h11  persistent connections (HTTP/1.1, no pipelining): the HTML's
//        connection is reused and k - 1 more are opened after the HTML
//   h2   one connection; all N requests sent at once (HTTP/2 multiplexing),
//        responses interleaved round-robin in 16 KiB DATA frames
//
// This is a model, not the measured system: it ignores delayed ACKs, pacing,
// slow start after idle, receive windows, TLS and DNS. The measured runs it is
// drawn beside come from Linux TCP and real HTTP servers and clients
// (http-experiments/ beside the note).

export type Proto = "h10" | "h11" | "h2";

export interface Path {
  rttMs: number;
  rateMbit: number;
}

export interface Page {
  objects: number;
  size: number; // bytes in each object and in the HTML
}

/** One response's timeline, ms from the start of the page load. */
export interface Rec {
  obj: number; // -1 for the HTML
  conn: number; // 1-based connection number
  queued: number; // when the page wanted it
  open: number | null; // connect() on a connection opened for it, else null
  connected: number | null;
  req: number; // request sent
  first: number; // first response byte arrives
  end: number; // last response byte arrives
}

export interface Load {
  recs: Rec[];
  plt: number;
  conns: number;
}

export const MSS = 1448; // payload bytes per segment with TCP timestamps, 1500-byte MTU
export const HEADER = 52; // IPv4 20 + TCP 20 + timestamp option 12
export const SYNACK = 60; // a SYN-ACK with options, on the wire
export const IW = 10; // RFC 6928 initial window
export const H1_HEAD = 167; // Node's HTTP/1.1 response header for these objects
export const H2_HEAD = 40 + 9; // HPACK-coded response HEADERS frame, with its frame header
export const H2_FRAME = 16384; // default SETTINGS_MAX_FRAME_SIZE
export const H2_FRAME_HEAD = 9;

/** Binary min-heap of timed events; ties run in insertion order. */
class Events {
  private h: { t: number; s: number; f: () => void }[] = [];
  private seq = 0;
  now = 0;
  at(t: number, f: () => void) {
    const h = this.h;
    h.push({ t, s: this.seq++, f });
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (h[p].t < h[i].t || (h[p].t === h[i].t && h[p].s < h[i].s)) break;
      [h[p], h[i]] = [h[i], h[p]];
      i = p;
    }
  }
  run() {
    const h = this.h;
    while (h.length) {
      const top = h[0];
      const last = h.pop()!;
      if (h.length) {
        h[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1;
          const r = l + 1;
          let m = i;
          const less = (a: number, b: number) => h[a].t < h[b].t || (h[a].t === h[b].t && h[a].s < h[b].s);
          if (l < h.length && less(l, m)) m = l;
          if (r < h.length && less(r, m)) m = r;
          if (m === i) break;
          [h[m], h[i]] = [h[i], h[m]];
          i = m;
        }
      }
      this.now = top.t;
      top.f();
    }
  }
}

/** A run of response bytes queued at the server: `bytes` of object `obj`. */
interface Chunk {
  obj: number;
  bytes: number;
  first: boolean; // holds the response's first byte
  last: boolean; // holds the response's last byte
}

interface Conn {
  id: number;
  cwnd: number;
  inflight: number;
  queue: Chunk[];
}

/** Simulates one page load and returns every response's timeline. */
export function simulate(proto: Proto, k: number, path: Path, page: Page): Load {
  const ev = new Events();
  const d = path.rttMs / 2;
  const msPerByte = 8e-3 / path.rateMbit; // ms to serialize one byte
  let linkFree = 0;
  const recs = new Map<number, Rec>();
  let nconn = 0;

  // Downstream link: FIFO, returns the arrival time at the client.
  const transmit = (wireBytes: number) => {
    const start = Math.max(ev.now, linkFree);
    linkFree = start + wireBytes * msPerByte;
    return linkFree + d;
  };

  const doneHooks = new Map<number, () => void>();

  const trySend = (c: Conn) => {
    while (c.inflight < c.cwnd && c.queue.length) {
      let room = MSS;
      const parts: Chunk[] = [];
      while (room > 0 && c.queue.length) {
        const q = c.queue[0];
        const take = Math.min(room, q.bytes);
        parts.push({ obj: q.obj, bytes: take, first: q.first, last: q.last && take === q.bytes });
        q.bytes -= take;
        q.first = false;
        room -= take;
        if (q.bytes === 0) c.queue.shift();
      }
      const payload = MSS - room;
      c.inflight += 1;
      const arrive = transmit(payload + HEADER);
      ev.at(arrive, () => {
        for (const p of parts) {
          const r = recs.get(p.obj)!;
          if (p.first) r.first = ev.now;
          if (p.last) {
            r.end = ev.now;
            doneHooks.get(p.obj)?.();
          }
        }
        ev.at(ev.now + d, () => {
          c.inflight -= 1;
          c.cwnd += 1;
          trySend(c);
        });
      });
    }
  };

  const respondH1 = (c: Conn, obj: number) => {
    c.queue.push({ obj, bytes: page.size + H1_HEAD, first: true, last: true });
    trySend(c);
  };

  const respondH2 = (c: Conn, objs: number[]) => {
    for (const o of objs) c.queue.push({ obj: o, bytes: H2_HEAD, first: true, last: false });
    const left = new Map(objs.map((o) => [o, page.size]));
    while (left.size) {
      for (const o of objs) {
        const n = left.get(o);
        if (n === undefined) continue;
        const take = Math.min(H2_FRAME, n);
        c.queue.push({ obj: o, bytes: take + H2_FRAME_HEAD, first: false, last: take === n });
        if (take === n) left.delete(o);
        else left.set(o, n - take);
      }
    }
    trySend(c);
  };

  const connect = (then: (c: Conn) => void) => {
    const c: Conn = { id: ++nconn, cwnd: IW, inflight: 0, queue: [] };
    const open = ev.now;
    ev.at(ev.now + d, () => {
      // SYN reaches the server; its SYN-ACK queues on the downstream link.
      const back = transmit(SYNACK);
      ev.at(back, () => then(c));
    });
    return { c, open };
  };

  const newRec = (obj: number, queued: number): Rec => {
    const r: Rec = { obj, conn: 0, queued, open: null, connected: null, req: 0, first: 0, end: 0 };
    recs.set(obj, r);
    return r;
  };

  // Sends one HTTP/1.x request on c; done() runs when the response has arrived.
  const requestH1 = (c: Conn, r: Rec, done: () => void) => {
    r.conn = c.id;
    r.req = ev.now;
    doneHooks.set(r.obj, done);
    ev.at(ev.now + d, () => respondH1(c, r.obj));
  };

  const fresh = (r: Rec, then: (c: Conn) => void) => {
    const { open } = connect((c) => {
      r.open = open;
      r.connected = ev.now;
      then(c);
    });
  };

  const objs = Array.from({ length: page.objects }, (_, i) => i);
  const html = newRec(-1, 0);

  if (proto === "h2") {
    fresh(html, (c) => {
      html.conn = c.id;
      html.req = ev.now;
      doneHooks.set(-1, () => {
        const t = ev.now;
        for (const o of objs) {
          const r = newRec(o, t);
          r.conn = c.id;
          r.req = t;
        }
        ev.at(t + d, () => respondH2(c, objs));
      });
      ev.at(ev.now + d, () => respondH2(c, [-1]));
    });
  } else {
    const persistent = proto === "h11";
    const workers = Math.max(1, Math.floor(k));
    fresh(html, (c0) => {
      requestH1(c0, html, () => {
        const queued = ev.now;
        const todo = [...objs];
        const worker = (reuse: Conn | null) => {
          const o = todo.shift();
          if (o === undefined) return;
          const r = newRec(o, queued);
          const go = (c: Conn) => requestH1(c, r, () => worker(persistent ? c : null));
          if (reuse) go(reuse);
          else fresh(r, go);
        };
        for (let w = 0; w < workers; w++) worker(w === 0 && persistent ? c0 : null);
      });
    });
  }

  ev.run();
  const list = [...recs.values()].sort((a, b) => a.obj - b.obj);
  return { recs: list, plt: Math.max(...list.map((r) => r.end)), conns: nconn };
}

/** Round-trip count of the idealized model in the text: no transmission time, every object fits one window. */
export function idealRtts(proto: Proto, k: number, n: number): number {
  const waves = Math.ceil(n / k);
  if (proto === "h2") return 3;
  if (proto === "h10") return 2 + 2 * waves;
  if (k === 1) return 2 + n;
  // Persistent: the HTML's connection starts at once, the others after a handshake.
  // The finishing time is the smallest T with sum over workers of objects done by T >= n.
  for (let t = 1; ; t++) {
    const done = t + (k - 1) * Math.max(0, t - 1);
    if (done >= n) return 2 + t;
  }
}
