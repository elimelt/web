// Linux's dynamic queue limits: lib/dynamic_queue_limits.c of v6.18, line for
// line but for the stall detector. All counters are 32-bit and wrap, as there.
const u32 = (n: number): number => n >>> 0;
const posdiff = (a: number, b: number): number => ((a - b) | 0) > 0 ? u32(a - b) : 0;
const UINT_MAX = 0xffffffff;

export class Dql {
  limit = 0;
  numQueued = 0;
  adjLimit = 0;
  lastObj = 0;
  numCompleted = 0;
  prevOvlimit = 0;
  prevNumQueued = 0;
  prevLastObj = 0;
  lowestSlack = UINT_MAX;
  slackStart: number;
  min: number;
  max: number;
  hold: number;

  /** now and hold are in ticks of the caller's clock; Linux holds for a second. */
  constructor(now: number, hold: number, min = 0, max = 1879048192) {
    this.slackStart = now;
    this.hold = hold;
    this.min = min;
    this.max = max;
    this.limit = min;
    this.adjLimit = 0;
  }

  /** What may still be queued. The stack goes on while this is not negative. */
  get avail(): number {
    return (this.adjLimit - this.numQueued) | 0;
  }

  queued(count: number): void {
    this.lastObj = count;
    this.numQueued = u32(this.numQueued + count);
  }

  completed(count: number, now: number): void {
    const completed = u32(this.numCompleted + count);
    let limit = this.limit;
    let ovlimit = posdiff(this.numQueued - this.numCompleted, limit);
    const inprogress = u32(this.numQueued - completed);
    const prevInprogress = u32(this.prevNumQueued - this.numCompleted);
    const allPrevCompleted = ((completed - this.prevNumQueued) | 0) >= 0;

    if ((ovlimit && !inprogress) || (this.prevOvlimit && allPrevCompleted)) {
      // The card may have run dry: grow by what went out since, at once.
      limit = u32(limit + posdiff(completed, this.prevNumQueued) + this.prevOvlimit);
      this.slackStart = now;
      this.lowestSlack = UINT_MAX;
    } else if (inprogress && prevInprogress && !allPrevCompleted) {
      // It never ran dry: remember the least that was left over ...
      let slack = posdiff(limit + this.prevOvlimit, 2 * (completed - this.numCompleted));
      const slackLast = this.prevOvlimit ? posdiff(this.prevLastObj, this.prevOvlimit) : 0;
      slack = Math.max(slack, slackLast);
      if (slack < this.lowestSlack) this.lowestSlack = slack;
      // ... and give that back after a second.
      if (now > this.slackStart + this.hold) {
        limit = posdiff(limit, this.lowestSlack);
        this.slackStart = now;
        this.lowestSlack = UINT_MAX;
      }
    }

    limit = Math.min(Math.max(limit, this.min), this.max);
    if (limit !== this.limit) {
      this.limit = limit;
      ovlimit = 0;
    }
    this.adjLimit = u32(limit + completed);
    this.prevOvlimit = ovlimit;
    this.prevLastObj = this.lastObj;
    this.numCompleted = completed;
    this.prevNumQueued = this.numQueued;
  }
}
