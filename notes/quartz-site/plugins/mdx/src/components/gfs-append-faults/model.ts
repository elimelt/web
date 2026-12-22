// The GFS append and write figure's model: one 64 MiB chunk with a primary
// and two secondaries, two clients whose writes and record appends the
// primary serializes (Ghemawat et al., SOSP 2003, sections 3.1 and 3.3), and
// failures the reader places on a replica at an offset. Contents are tracked
// per MiB, which is all the figure draws.
//
// Model choices the paper leaves open: requests from the two clients reach
// the primary alternately; a client whose mutation fails retries it after the
// other client's next request, up to three attempts in all; a replica that
// fails writes the mutation's bytes up to the failure offset and stops; a
// failure at the primary means the mutation is never forwarded. A record
// append that does not fit pads the chunk on every replica and goes to the
// next chunk, off the figure.

export const CHUNK = 64;
export const MAX_ATTEMPTS = 3;
export const REPLICAS = ["P", "A", "B"] as const;
export const REPLICA_NAME = ["Primary", "Secondary A", "Secondary B"];

export interface Operation {
  id: string;
  client: 0 | 1;
  kind: "write" | "append";
  size: number;
  /** For writes: the file offset within the chunk. */
  offset?: number;
}

export type Cell =
  | { kind: "empty" }
  | { kind: "pad" }
  | { kind: "data"; op: string; attempt: number; part: number };

/** A failure: the count-th..first attempts covering this MiB on this replica fail there. */
export interface Fault {
  replica: number;
  at: number;
  count: number;
}

export interface Attempt {
  serial: number;
  op: string;
  client: number;
  attempt: number;
  /** "pad" is the padding mutation the primary issues for an append that does not fit; "full" an append refused by a chunk already padded. */
  kind: "write" | "append" | "pad" | "full";
  start: number;
  end: number;
  /** Replicas that failed, and where. */
  failed: { replica: number; at: number }[];
}

export interface Result {
  op: string;
  client: number;
  kind: "write" | "append";
  attempts: number;
  /** ok: acknowledged at offset; error: retries exhausted; next: retried on the next chunk. */
  status: "ok" | "error" | "next";
  offset?: number;
}

export interface Run {
  cells: Cell[][];
  log: Attempt[];
  results: Result[];
}

const same = (a: Cell, b: Cell): boolean =>
  a.kind === b.kind && (a.kind !== "data" || (b.kind === "data" && a.op === b.op && a.attempt === b.attempt && a.part === b.part));

export function simulate(ops: Operation[], faults: Fault[]): Run {
  const cells: Cell[][] = REPLICAS.map(() => Array.from({ length: CHUNK }, () => ({ kind: "empty" }) as Cell));
  const remaining = new Map<string, number>();
  for (const f of faults) if (f.count > 0) remaining.set(`${f.replica}:${f.at}`, (remaining.get(`${f.replica}:${f.at}`) ?? 0) + f.count);
  const log: Attempt[] = [];
  const results: Result[] = [];
  // Arrival order at the primary: the clients' requests alternate.
  const queues = [ops.filter((o) => o.client === 0), ops.filter((o) => o.client === 1)];
  const pending: { op: Operation; attempt: number }[] = [];
  for (let i = 0; i < Math.max(queues[0].length, queues[1].length); i++) {
    for (const q of queues) if (q[i]) pending.push({ op: q[i], attempt: 1 });
  }
  let end = 0; // the primary's end of chunk

  /** Applies one mutation to [start, end) with data from fill, returning the replicas that failed. */
  const mutate = (start: number, stop: number, fill: (i: number) => Cell): { replica: number; at: number }[] => {
    const failed: { replica: number; at: number }[] = [];
    const order = [0, 1, 2]; // the primary first; it forwards only if it succeeded
    for (const r of order) {
      if (r > 0 && failed.some((f) => f.replica === 0)) break;
      let failAt = -1;
      for (let i = start; i < stop; i++) {
        const key = `${r}:${i}`;
        if ((remaining.get(key) ?? 0) > 0) {
          remaining.set(key, remaining.get(key)! - 1);
          failAt = i;
          break;
        }
      }
      const upTo = failAt < 0 ? stop : failAt;
      for (let i = start; i < upTo; i++) cells[r][i] = fill(i);
      if (failAt >= 0) failed.push({ replica: r, at: failAt });
    }
    return failed;
  };

  while (pending.length) {
    const { op, attempt } = pending.shift()!;
    let start: number;
    if (op.kind === "write") {
      start = op.offset ?? 0;
    } else {
      if (end + op.size > CHUNK) {
        // Pad the rest of the chunk on every replica; the client retries on the next chunk.
        if (end < CHUNK) {
          const s = end;
          const failed = mutate(s, CHUNK, () => ({ kind: "pad" }));
          log.push({ serial: log.length + 1, op: op.id, client: op.client, attempt, kind: "pad", start: s, end: CHUNK, failed });
          end = CHUNK;
        } else {
          log.push({ serial: log.length + 1, op: op.id, client: op.client, attempt, kind: "full", start: CHUNK, end: CHUNK, failed: [] });
        }
        results.push({ op: op.id, client: op.client, kind: op.kind, attempts: attempt, status: "next" });
        continue;
      }
      start = end;
    }
    const stop = Math.min(CHUNK, start + op.size);
    const failed = mutate(start, stop, (i) => ({ kind: "data", op: op.id, attempt, part: i - start }));
    end = Math.max(end, stop);
    log.push({ serial: log.length + 1, op: op.id, client: op.client, attempt, kind: op.kind, start, end: stop, failed });
    if (!failed.length) {
      results.push({ op: op.id, client: op.client, kind: op.kind, attempts: attempt, status: "ok", offset: start });
    } else if (attempt >= MAX_ATTEMPTS) {
      results.push({ op: op.id, client: op.client, kind: op.kind, attempts: attempt, status: "error" });
    } else {
      // The retry reaches the primary after the other client's next request.
      const other = pending.findIndex((p) => p.op.client !== op.client);
      pending.splice(other < 0 ? 0 : other + 1, 0, { op, attempt: attempt + 1 });
    }
  }
  return { cells, log, results };
}

export type RegionState = "defined" | "undefined" | "inconsistent" | "padding" | "empty";

export interface Region {
  start: number;
  end: number;
  state: RegionState;
}

/**
 * Each MiB's state. Inconsistent where the replicas differ, and also where
 * they agree on what a failed mutation left (its data, or nothing within its
 * extent), since the failed mutation's region as a whole is inconsistent.
 * Otherwise padding, or data that is defined if its mutation is present in
 * its entirety on every replica and consistent but undefined if not.
 */
export function cellStates(ops: Operation[], run: Run): RegionState[] {
  const sizeOf = new Map(ops.map((o) => [o.id, o.size]));
  const failedAttempt = new Set(run.log.filter((a) => a.failed.length).map((a) => `${a.op}#${a.attempt}`));
  const inFailedExtent = (i: number) => run.log.some((a) => a.failed.length && a.kind !== "pad" && a.kind !== "full" && a.start <= i && i < a.end);
  const out: RegionState[] = [];
  for (let i = 0; i < CHUNK; i++) {
    const c = run.cells[0][i];
    if (!run.cells.every((r) => same(r[i], c))) out.push("inconsistent");
    else if (c.kind === "empty") out.push(inFailedExtent(i) ? "inconsistent" : "empty");
    else if (c.kind === "data" && failedAttempt.has(`${c.op}#${c.attempt}`)) out.push("inconsistent");
    else if (c.kind === "pad") out.push("padding");
    else {
      // Defined if this mutation's data is present in its entirety, identically on every replica.
      const start = i - c.part;
      const size = sizeOf.get(c.op) ?? 0;
      let whole = start >= 0 && start + size <= CHUNK;
      for (let j = start; whole && j < start + size; j++) {
        const want: Cell = { kind: "data", op: c.op, attempt: c.attempt, part: j - start };
        whole = run.cells.every((r) => same(r[j], want));
      }
      out.push(whole ? "defined" : "undefined");
    }
  }
  return out;
}

export function regions(states: RegionState[]): Region[] {
  const out: Region[] = [];
  for (let i = 0; i < states.length; i++) {
    const last = out[out.length - 1];
    if (last && last.state === states[i] && last.end === i) last.end = i + 1;
    else out.push({ start: i, end: i + 1, state: states[i] });
  }
  return out;
}

export interface Segment {
  start: number;
  end: number;
  cell: Cell;
  /** For data: whether the run is one whole copy of its mutation (a record whose checksum verifies). */
  whole: boolean;
}

/** One replica's chunk as runs of one mutation attempt's data, padding or nothing. */
export function segments(ops: Operation[], cells: Cell[]): Segment[] {
  const sizeOf = new Map(ops.map((o) => [o.id, o.size]));
  const out: Segment[] = [];
  let i = 0;
  while (i < cells.length) {
    const c = cells[i];
    let j = i + 1;
    if (c.kind === "data") {
      while (j < cells.length && cells[j].kind === "data" && same(cells[j], { ...c, part: c.part + (j - i) })) j++;
    } else {
      while (j < cells.length && cells[j].kind === c.kind) j++;
    }
    const whole = c.kind === "data" && c.part === 0 && j - i === sizeOf.get(c.op);
    out.push({ start: i, end: j, cell: c, whole });
    i = j;
  }
  return out;
}

/**
 * What a reader of one replica gets. For record appends: the records whose
 * checksums verify, in order, duplicates included; fragments and padding are
 * skipped. For writes: the byte ranges each write left.
 */
export function readerView(ops: Operation[], cells: Cell[]): { item: string; dup: boolean; partial: boolean }[] {
  const kindOf = new Map(ops.map((o) => [o.id, o.kind]));
  const seen = new Set<string>();
  const out: { item: string; dup: boolean; partial: boolean }[] = [];
  for (const s of segments(ops, cells)) {
    if (s.cell.kind !== "data") continue;
    const op = s.cell.op;
    if (kindOf.get(op) === "append" && !s.whole) continue;
    out.push({ item: op, dup: seen.has(op), partial: !s.whole });
    seen.add(op);
  }
  return out;
}

export const PRESETS: Record<string, { ops: Operation[]; faults: Fault[] }> = {
  append: {
    ops: [
      { id: "r1", client: 0, kind: "append", size: 16 },
      { id: "r2", client: 1, kind: "append", size: 12 },
      { id: "r3", client: 0, kind: "append", size: 14 },
      { id: "r4", client: 1, kind: "append", size: 16 },
    ],
    faults: [{ replica: 2, at: 22, count: 1 }],
  },
  write: {
    ops: [
      { id: "w1", client: 0, kind: "write", size: 24, offset: 4 },
      { id: "w2", client: 1, kind: "write", size: 24, offset: 16 },
      { id: "w3", client: 0, kind: "write", size: 12, offset: 46 },
    ],
    faults: [],
  },
};
export const presetKey = (v: unknown): "append" | "write" => (v === "write" ? "write" : "append");
