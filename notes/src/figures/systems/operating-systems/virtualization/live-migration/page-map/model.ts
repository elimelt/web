// Pre-copy, one page at a time: 65,536 pages, a link that takes 8,192 of them a
// second in address order, and a machine writing to random pages meanwhile.
// The sender always knows which pages are out of date.

export const SIDE = 256;
export const PAGES = SIDE * SIDE;
/** Pages a second at 32 MiB/s. */
export const LINK = 8192;
export const END = 30;
export const RATES = [4000, 8000, 12000];

export const WAITING = 0;
export const SENT = 1;
export const AGAIN = 2;

export interface Point {
  t: number;
  left: number;
}

/** Pages left after t seconds, averaged over many machines: one exponential. */
export function expected(rate: number, t: number, pages = PAGES, link = LINK): number {
  const settle = pages * (1 - link / rate);
  return Math.max(0, settle + (pages - settle) * Math.exp((-rate * t) / pages));
}

export class Copy {
  readonly rate: number;
  readonly state = new Uint8Array(PAGES);
  left = PAGES;
  t = 0;
  /** Writes so far, and those that put a sent page back on the list. */
  writes = 0;
  costly = 0;
  /** Set when the machine stops: how many pages were left. */
  stoppedAt: number | null = null;
  readonly line: Point[] = [{ t: 0, left: PAGES }];
  /** Pages left in each row of the map, so the sender can pass over finished rows. */
  private readonly rows = new Uint16Array(SIDE).fill(SIDE);
  private front = 0;
  private seed: number;
  private owedWrites = 0;
  private owedSends = 0;

  constructor(rate: number, seed = 1) {
    this.rate = rate;
    this.seed = seed;
  }

  private random(): number {
    let s = this.seed;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.seed = s >>> 0;
    return this.seed / 4294967296;
  }

  private write(): void {
    const p = Math.floor(this.random() * PAGES);
    this.writes++;
    if (this.state[p] !== SENT) return;
    this.state[p] = AGAIN;
    this.rows[p >> 8]++;
    this.left++;
    this.costly++;
  }

  private send(): void {
    if (!this.left) return;
    while (this.state[this.front] === SENT) {
      const row = this.front >> 8;
      this.front = (this.rows[row] ? this.front + 1 : (row + 1) * SIDE) % PAGES;
    }
    this.state[this.front] = SENT;
    this.rows[this.front >> 8]--;
    this.left--;
    this.front = (this.front + 1) % PAGES;
  }

  /** Runs for dt seconds, writes and sends in a random order. A stopped machine doesn't write. */
  run(dt: number): void {
    // Short steps, so that a long skip draws the same curve as watching.
    for (let rest = dt; rest > 1e-9; rest -= 0.05) {
      const step = Math.min(rest, 0.05);
      this.owedSends += LINK * step;
      if (this.stoppedAt === null) this.owedWrites += this.rate * step;
      let sends = Math.floor(this.owedSends);
      let writes = Math.floor(this.owedWrites);
      this.owedSends -= sends;
      this.owedWrites -= writes;
      while (sends + writes > 0) {
        if (this.random() * (sends + writes) < sends) {
          sends--;
          this.send();
        } else {
          writes--;
          this.write();
        }
      }
      this.t += step;
      if (this.stoppedAt === null && this.t - this.line[this.line.length - 1].t > 0.0999) this.line.push({ t: this.t, left: this.left });
    }
  }

  stop(): void {
    this.stoppedAt = this.left;
    this.line.push({ t: this.t, left: this.left });
  }

  get moved(): boolean {
    return this.stoppedAt !== null && this.left === 0;
  }
}

export const pause = (left: number): number => left / LINK;
