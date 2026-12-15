// Replays FSDP2 event traces recorded on rank 0 of four gloo processes by
// content/ml/training-systems/distributed/zero-and-fsdp/fsdp_trace.py (one
// training step of an embedding, four MLP blocks and a head, each block and
// the root wrapped with fully_shard). Each event carries the bytes of
// unsharded parameter storage and of flat all-gather buffers that FSDP held
// right after it. Nothing here simulates FSDP: the state at step i is
// rebuilt from the recorded events 0..i.

import data from "../../../../../../content/ml/training-systems/distributed/zero-and-fsdp/replay.json";

export type Kind =
  | "step_start"
  | "ag_start"
  | "ag_end"
  | "copied"
  | "copy_out"
  | "fwd_start"
  | "fwd_end"
  | "loss"
  | "bwd_start"
  | "bwd_end"
  | "post_backward"
  | "reshard"
  | "rs_start"
  | "rs_end"
  | "backward_done";

/** [kind, unit or compute module, prefetch pass, unsharded bytes, flat-buffer bytes, bytes sent] */
export type RawEvent = [Kind, string | null, string, number, number, number];

export interface Trace {
  units: Record<string, number>;
  sharded: number;
  configs: Record<string, RawEvent[]>;
}

export const TRACE = data as unknown as Trace;
export const RESHARD = ["true", "false"] as const;
export const PREFETCH = ["off", "default", "explicit"] as const;
export type Reshard = (typeof RESHARD)[number];
export type Prefetch = (typeof PREFETCH)[number];

export const UNITS = Object.keys(TRACE.units);

/** The FSDP unit a compute module belongs to: the embedding and head are in the root unit. */
export const unitOf = (name: string | null): string | null =>
  name === "emb" || name === "head" ? "root" : name;

export const configKey = (r: Reshard, p: Prefetch) => `${r}-${p}`;

export function events(r: Reshard, p: Prefetch): RawEvent[] {
  const ev = TRACE.configs[configKey(r, p)];
  if (!ev) throw new Error(`no trace for reshard=${r}, prefetch=${p}`);
  return ev;
}

export type UnitStatus = "sharded" | "gathering" | "buffered" | "unsharded";

export interface UnitState {
  unit: string;
  status: UnitStatus;
  /** bytes of this unit's flat all-gather buffers alive after the event */
  buffer: number;
  /** this unit's parameters are unsharded */
  unsharded: boolean;
  computing: "" | "forward" | "backward";
}

export interface Snapshot {
  index: number;
  kind: Kind;
  name: string | null;
  phase: "forward" | "backward";
  units: UnitState[];
  inFlight: { op: "all-gather" | "reduce-scatter"; unit: string } | null;
  unshardedBytes: number;
  bufferBytes: number;
  held: number;
  /** buffers attributed to units, oldest first; their sum equals bufferBytes */
  buffers: { unit: string; bytes: number }[];
  prefetch: string;
  sent: number;
}

/**
 * Rebuilds the state after each event. Flat buffers are attributed to units
 * by order of allocation: a buffer appears at its all-gather's start, and when
 * the recorded buffer total falls, the oldest buffers are the ones released
 * (FSDP keeps at most one finished buffer from the forward copy-in overlap,
 * which is always the oldest). replay() throws if this attribution does not
 * reproduce the recorded totals exactly.
 */
export function replay(ev: RawEvent[]): Snapshot[] {
  const unsharded = new Set<string>();
  let buffers: { unit: string; bytes: number }[] = [];
  let inFlight: Snapshot["inFlight"] = null;
  let computing: { unit: string; dir: "forward" | "backward" } | null = null;
  let phase: Snapshot["phase"] = "forward";
  const out: Snapshot[] = [];
  ev.forEach(([kind, name, by, un, ag, sent], index) => {
    const unit = unitOf(name);
    switch (kind) {
      case "ag_start":
        inFlight = { op: "all-gather", unit: unit! };
        buffers.push({ unit: unit!, bytes: TRACE.units[unit!] });
        break;
      case "ag_end":
      case "rs_end":
        inFlight = null;
        break;
      case "rs_start":
        inFlight = { op: "reduce-scatter", unit: unit! };
        break;
      case "copied":
        unsharded.add(unit!);
        break;
      case "reshard":
        unsharded.delete(unit!);
        break;
      case "fwd_start":
        computing = { unit: unit!, dir: "forward" };
        break;
      case "bwd_start":
        computing = { unit: unit!, dir: "backward" };
        break;
      case "fwd_end":
      case "bwd_end":
        computing = null;
        break;
      case "post_backward":
        computing = null;
        break;
      case "loss":
        phase = "backward";
        break;
    }
    // release the oldest buffers until the attributed total matches the record
    let total = buffers.reduce((s, b) => s + b.bytes, 0);
    while (total > ag && buffers.length) {
      total -= buffers[0].bytes;
      buffers = buffers.slice(1);
    }
    if (total !== ag) throw new Error(`event ${index} (${kind} ${name}): buffers ${total} != recorded ${ag}`);
    const unshardedSum = [...unsharded].reduce((s, u) => s + TRACE.units[u], 0);
    if (unshardedSum !== un) throw new Error(`event ${index} (${kind} ${name}): unsharded ${unshardedSum} != recorded ${un}`);
    const units = UNITS.map((u): UnitState => {
      const buf = buffers.filter((b) => b.unit === u).reduce((s, b) => s + b.bytes, 0);
      const gathering = inFlight !== null && inFlight.op === "all-gather" && inFlight.unit === u;
      const status: UnitStatus = gathering ? "gathering" : unsharded.has(u) ? "unsharded" : buf ? "buffered" : "sharded";
      return {
        unit: u,
        status,
        buffer: buf,
        unsharded: unsharded.has(u),
        computing: computing && computing.unit === u ? computing.dir : "",
      };
    });
    out.push({
      index,
      kind,
      name,
      phase,
      units,
      inFlight,
      unshardedBytes: un,
      bufferBytes: ag,
      held: un + ag,
      buffers: buffers.map((b) => ({ ...b })),
      prefetch: by,
      sent,
    });
  });
  return out;
}

/**
 * Closed-form peak of unsharded parameters plus flat all-gather buffers, for
 * a root unit of Ur bytes that stays unsharded from its forward to the end of
 * the backward (fully_shard's default for the root) and L blocks of Ub bytes.
 * The forward keeps the previous unit's flat buffer until the next unit's
 * copy-out, so two buffers or one buffer and one copy coexist; explicit
 * forward prefetch adds the next unit's buffer during the current unit's
 * computation; without resharding every block stays unsharded until its
 * backward.
 */
export function peakFormula(r: Reshard, p: Prefetch, Ur: number, Ub: number, L: number): number {
  if (r === "false") return Ur + (L + 1) * Ub;
  if (p === "explicit") return Ur + 3 * Ub;
  return Math.max(2 * Ur + Ub, Ur + 2 * Ub);
}

export function formulaText(r: Reshard, p: Prefetch): string {
  if (r === "false") return "U_root + (L + 1) U_block";
  if (p === "explicit") return "U_root + 3 U_block";
  return "max(2 U_root + U_block, U_root + 2 U_block)";
}

export function peakOf(snaps: Snapshot[]): { held: number; index: number } {
  let best = { held: -1, index: 0 };
  for (const s of snaps) if (s.held > best.held) best = { held: s.held, index: s.index };
  return best;
}

export function blockCount(): number {
  return UNITS.filter((u) => u.startsWith("blocks.")).length;
}

const ORDINAL = (u: string) => (u === "root" ? "the root unit" : `block ${u.split(".")[1]}`);

/** One sentence describing what happened at this event. */
export function describe(s: Snapshot): string {
  const u = s.name === null ? "" : unitOf(s.name)!;
  const who = s.name === "emb" ? "the embedding" : s.name === "head" ? "the LayerNorm and head" : ORDINAL(u);
  const kb = (b: number) => `${(b / 1024).toFixed(1)} KiB`;
  switch (s.kind) {
    case "step_start":
      return "Step begins. Every unit holds only its sharded parameters.";
    case "ag_start": {
      const src =
        s.prefetch === "forward"
          ? "issued early by explicit forward prefetch"
          : s.prefetch === "backward"
            ? "issued early by backward prefetch from the unit whose backward is starting"
            : s.phase === "forward"
              ? `issued by ${ORDINAL(u)}'s pre-forward hook`
              : `issued by ${ORDINAL(u)}'s pre-backward hook`;
      return `All-gather of ${ORDINAL(u)} starts (${kb(TRACE.units[u])} output into a new flat buffer), ${src}.`;
    }
    case "ag_end":
      return `All-gather of ${ORDINAL(u)} finished; rank 0 wrote ${s.sent.toLocaleString("en-US")} bytes to its sockets.`;
    case "copied":
      return `Copy-out of ${ORDINAL(u)}: the flat buffer is copied into one tensor per parameter, so both exist at this point.`;
    case "copy_out":
      return s.phase === "forward"
        ? `${cap(ORDINAL(u))} is unsharded. Its flat buffer is kept until the next unit's copy-out (forward copy-in overlap).`
        : `${cap(ORDINAL(u))} is unsharded and its flat buffer is released.`;
    case "fwd_start":
      return `Forward computation of ${who}.`;
    case "fwd_end":
      return `Forward computation of ${who} finished.`;
    case "loss":
      return "Forward pass complete; the root's post-forward hook released the last retained flat buffer.";
    case "bwd_start":
      return `Backward computation of ${who}.`;
    case "bwd_end":
      return `Backward computation of ${who} finished.`;
    case "post_backward":
      return `Post-backward hook of ${ORDINAL(u)}: its unsharded gradients are taken for reduction.`;
    case "reshard":
      return `${cap(ORDINAL(u))} resharded: its unsharded storage is resized to 0 bytes.`;
    case "rs_start":
      return `Reduce-scatter of ${ORDINAL(u)}'s gradients (${kb(TRACE.units[u])} input).`;
    case "rs_end":
      return `Reduce-scatter of ${ORDINAL(u)} finished; rank 0 wrote ${s.sent.toLocaleString("en-US")} bytes.`;
    case "backward_done":
      return "Backward complete. Each rank holds only sharded parameters and sharded gradients.";
  }
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
