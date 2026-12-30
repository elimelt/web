// One TCP connection with a slow program at its receiving end, advanced in
// steps of simulated time. The receiver follows Linux 6.18's own rules for
// choosing and announcing its window; the sender always has data to send.
// model.test.ts replays runs recorded from the kernel and compares.
//
// Left out: congestion control, retransmission of data, and the memory a
// kernel spends on packet headers. Only window updates can be lost here.

export const MSS = 1448; // payload of a full segment
export const HEADER = 52; // IP, TCP and timestamps
export const ROOM = 14 * MSS; // what fits when a program asked for SO_RCVBUF = 16 KiB
export const OFFER = ROOM - MSS; // the most Linux announces of it (tcp_init_buffer_space)
export const ONE_WAY = 300; // ms
export const BYTES_PER_MS = 1250; // 10 Mbit/s
export const FIRST_FLIGHT = 10; // segments, the usual initial congestion window
const PROBE_CAP = 120_000;
const RTO_FLOOR = 2 * ONE_WAY + 200;

export interface Packet {
  from: "sender" | "receiver";
  kind: "data" | "probe" | "ack" | "update";
  sent: number;
  due: number;
  seq: number; // first byte, or the byte an ACK asks for next
  len: number;
  window: number; // carried by an ACK
  lost: boolean;
}
export interface Step { t: number; v: number }
export interface Call { t: number; asked: number; got: number }

export class Connection {
  now = 0;
  packets: Packet[] = [];
  calls: Call[] = [];
  /** Bytes free in the receiver's buffer, and the last window the sender heard. */
  room: Step[] = [{ t: 0, v: ROOM }];
  heard: Step[] = [{ t: 0, v: OFFER }];
  /** Announce every free byte, and send into any window, however small. */
  eager = false;
  /** The program reads each segment the moment it arrives. */
  greedy = false;
  /** Lose the next window update. */
  loseNext = false;
  nextProbe: number | null = null;

  private wire: Packet[] = []; // under way, in order of arrival
  private linkFree = 0;
  // Receiver, named as in the kernel: next byte expected, next byte to read,
  // and the window last announced with the byte it counted from.
  private rcvNxt = 0;
  private copied = 0;
  private rcvWup = 0;
  private rcvWnd = OFFER;
  // Sender.
  private una = 0;
  private nxt = 0;
  private edge = OFFER;
  private backoff = 0;
  private flight = FIRST_FLIGHT;
  // The retransmission timeout closes in on its floor by a quarter per round
  // trip that carried data, from a start that leaves the recorded 1.72 s
  // after the two round trips it takes to fill the buffer.
  private rto = RTO_FLOOR + 920 / 0.75 ** 2;
  private round = 0;

  constructor() {
    this.send();
  }

  get free(): number { return ROOM - (this.rcvNxt - this.copied); }
  get unread(): number { return this.rcvNxt - this.copied; }
  get read(): number { return this.copied; }
  get lastHeard(): number { return this.heard[this.heard.length - 1].v; }
  /** Room the receiver has announced and not yet seen filled. */
  get offered(): number { return Math.max(0, this.rcvWup + this.rcvWnd - this.rcvNxt); }
  get onTheWay(): Packet[] { return this.wire.filter((p) => !p.lost); }

  advance(to: number): void {
    for (;;) {
      const arrival = this.wire[0]?.due ?? Infinity;
      const t = Math.min(arrival, this.nextProbe ?? Infinity);
      if (t > to) break;
      this.now = t;
      if (t === arrival) this.arrive(this.wire.shift()!);
      else this.probe();
    }
    this.now = Math.max(this.now, to);
  }

  /** The program calls recv(n) now. */
  recv(n: number): number {
    const got = Math.min(n, this.unread);
    this.calls.push({ t: this.now, asked: n, got });
    if (!got) return 0;
    const unacked = this.rcvNxt - this.rcvWup;
    this.copied += got;
    note(this.room, this.now, this.free);
    // __tcp_cleanup_rbuf: speak up only if the window at least doubles.
    const window = this.select();
    const worthIt = this.eager ? window > this.offered : 2 * this.offered <= OFFER && window > 0 && window >= 2 * this.offered;
    if (worthIt || unacked > MSS) this.ack(worthIt ? "update" : "ack");
    return got;
  }

  /** __tcp_select_window, for a connection without window scaling. */
  private select(): number {
    const free = this.free;
    if (this.eager) return Math.min(free, OFFER);
    if (free < OFFER / 2 && free < MSS) return 0; // Linux also asks for 1/16 of the buffer, which is less here
    const window = this.rcvWnd;
    if (free > OFFER) return OFFER;
    return window <= free - MSS || window > free ? Math.floor(free / MSS) * MSS : window;
  }

  private ack(kind: "ack" | "update"): void {
    // tcp_select_window: an offer already made is never taken back.
    this.rcvWnd = Math.max(this.select(), this.offered);
    this.rcvWup = this.rcvNxt;
    const lost = kind === "update" && this.loseNext;
    if (lost) this.loseNext = false;
    this.put({ from: "receiver", kind, sent: this.now, due: this.now + ONE_WAY, seq: this.rcvNxt, len: 0, window: this.rcvWnd, lost });
  }

  private put(p: Packet): void {
    this.packets.push(p);
    let i = this.wire.length;
    while (i > 0 && this.wire[i - 1].due > p.due) i--;
    this.wire.splice(i, 0, p);
  }

  private emit(kind: "data" | "probe", seq: number, len: number): void {
    const sent = Math.max(this.now, this.linkFree);
    this.linkFree = sent + (len + HEADER) / BYTES_PER_MS;
    this.put({ from: "sender", kind, sent, due: this.linkFree + ONE_WAY, seq, len, window: 0, lost: false });
  }

  private send(): void {
    for (;;) {
      const len = Math.min(MSS, this.edge - this.nxt);
      if (len <= 0 || (len < MSS && !this.eager) || this.nxt + len > this.una + this.flight * MSS) break;
      this.emit("data", this.nxt, len);
      this.nxt += len;
    }
    if (this.nxt > this.una) {
      this.nextProbe = null;
      this.backoff = 0;
    } else this.nextProbe = this.now + Math.min(PROBE_CAP, this.rto * 2 ** this.backoff);
  }

  private probe(): void {
    // An empty segment one byte below what was acknowledged; it must be answered.
    this.emit("probe", this.una - 1, 0);
    this.backoff++;
    this.nextProbe = this.now + Math.min(PROBE_CAP, this.rto * 2 ** this.backoff);
  }

  private arrive(p: Packet): void {
    if (p.lost) return;
    if (p.from === "sender") {
      if (p.len) {
        this.rcvNxt = p.seq + p.len;
        note(this.room, this.now, this.free);
      }
      this.ack("ack");
      if (this.greedy) this.recv(ROOM);
    } else {
      if (p.seq > this.una) this.flight += Math.ceil((p.seq - this.una) / MSS);
      this.una = Math.max(this.una, p.seq);
      if (this.una > this.round) {
        this.round = this.nxt;
        this.rto = RTO_FLOOR + (this.rto - RTO_FLOOR) * 0.75;
      }
      this.edge = Math.max(this.edge, p.seq + p.window);
      note(this.heard, this.now, p.window);
      this.send();
    }
  }
}

function note(steps: Step[], t: number, v: number): void {
  const last = steps[steps.length - 1];
  if (last.v === v) return;
  if (last.t === t) last.v = v;
  else steps.push({ t, v });
}
