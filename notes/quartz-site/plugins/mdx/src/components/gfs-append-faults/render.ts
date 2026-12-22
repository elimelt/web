// Markup for the GFS append and write figure: the two clients' operations,
// the three replicas' chunks as byte strips the reader clicks to place
// failures, the region states, the primary's serial order and what a reader
// of each replica gets. The build renders a preset; the client redraws from
// the same functions as failures change.

import { esc } from "../../shared/format";
import { cellStates, CHUNK, MAX_ATTEMPTS, presetKey, PRESETS, readerView, regions, REPLICA_NAME, REPLICAS, segments, simulate, type Fault, type Operation, type RegionState, type Run } from "./model";

export interface State {
  preset: "append" | "write";
  ops: Operation[];
  faults: Fault[];
  /** Keyboard cursor: a replica and a MiB. */
  cursor: { replica: number; at: number } | null;
}

export function initialState(preset: unknown): State {
  const key = presetKey(preset);
  return { preset: key, ops: PRESETS[key].ops, faults: PRESETS[key].faults.map((f) => ({ ...f })), cursor: null };
}

const W = 520;
const X0 = 26;
const X1 = W - 6;
const U = (X1 - X0) / CHUNK;
const ROW = 34;
const SH = 24;
const Y0 = 6;
const BAND = Y0 + 3 * ROW + 2;
const H = BAND + 34;
export const xOf = (mib: number): number => X0 + mib * U;
export const mibAt = (x: number): number => Math.max(0, Math.min(CHUNK - 1, Math.floor((x - X0) / U)));

const STATE_LABEL: Record<RegionState, string> = {
  defined: "defined",
  undefined: "consistent but undefined",
  inconsistent: "inconsistent",
  padding: "padding",
  empty: "not written",
};
const clientOf = (ops: Operation[], id: string) => ops.find((o) => o.id === id)?.client ?? 0;
const tick = (a: number) => (a > 1 ? `·${a}` : "");

export function strips(state: State, run: Run, focusable: boolean): string {
  const parts: string[] = [];
  const states = cellStates(state.ops, run);
  REPLICAS.forEach((name, r) => {
    const y = Y0 + r * ROW;
    const segs = segments(state.ops, run.cells[r]);
    const desc = segs
      .filter((s) => s.cell.kind !== "empty")
      .map((s) => `${s.cell.kind === "pad" ? "padding" : `${s.cell.kind === "data" ? s.cell.op + tick(s.cell.attempt) : ""}${s.whole ? "" : " fragment"}`} ${s.start} to ${s.end} MiB`)
      .join(", ");
    const cur = state.cursor?.replica === r ? state.cursor.at : 0;
    const faultsHere = state.faults.filter((f) => f.replica === r && f.count > 0);
    const label = `${REPLICA_NAME[r]}'s chunk: ${desc || "empty"}. Failures at ${faultsHere.length ? faultsHere.map((f) => `${f.at} MiB${f.count > 1 ? ` (${f.count} attempts)` : ""}`).join(", ") : "no offsets"}. Arrow keys choose an offset; Enter adds or removes a failure there.`;
    parts.push(
      `<g class="gfs-append-faults-strip" data-replica="${r}" tabindex="${focusable ? 0 : -1}" role="slider" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="${CHUNK - 1}" aria-valuenow="${cur}" aria-valuetext="${cur} MiB">`,
      `<text class="gfs-append-faults-rname" x="2" y="${y + SH / 2 + 5}">${name}</text>`,
      `<rect class="gfs-append-faults-bg" x="${X0}" y="${y}" width="${X1 - X0}" height="${SH}"/>`,
    );
    for (const s of segs) {
      const x = xOf(s.start);
      const w = (s.end - s.start) * U;
      if (s.cell.kind === "empty") continue;
      if (s.cell.kind === "pad") {
        parts.push(`<rect class="gfs-append-faults-pad" x="${x}" y="${y}" width="${w}" height="${SH}"/>`);
        continue;
      }
      const c = clientOf(state.ops, s.cell.op);
      parts.push(`<rect class="gfs-append-faults-seg gfs-append-faults-c${c}${s.whole ? "" : " gfs-append-faults-frag"}" x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${SH - 1}"/>`);
      if (w >= 22) parts.push(`<text class="gfs-append-faults-slabel" x="${x + w / 2}" y="${y + SH / 2 + 4}">${s.cell.op}${tick(s.cell.attempt)}</text>`);
    }
    for (const f of faultsHere) {
      const x = xOf(f.at);
      parts.push(`<g class="gfs-append-faults-fault"><line x1="${x}" x2="${x}" y1="${y - 3}" y2="${y + SH + 3}"/><text x="${x + 2}" y="${y - 1}">✕${f.count > 1 ? f.count : ""}</text></g>`);
    }
    if (state.cursor?.replica === r) {
      parts.push(`<rect class="gfs-append-faults-cursor" x="${xOf(state.cursor.at)}" y="${y - 2}" width="${U}" height="${SH + 4}"/>`);
    }
    parts.push(`<rect class="gfs-append-faults-hit" x="${X0}" y="${y - 4}" width="${X1 - X0}" height="${SH + 8}"/></g>`);
  });
  for (const g of regions(states)) {
    if (g.state === "empty") continue;
    const x = xOf(g.start);
    const w = (g.end - g.start) * U;
    parts.push(`<rect class="gfs-append-faults-band" data-state="${g.state}" x="${x}" y="${BAND}" width="${w}" height="8"><title>${STATE_LABEL[g.state]}, ${g.start} to ${g.end} MiB</title></rect>`);
  }
  for (let m = 0; m <= CHUNK; m += 16) {
    parts.push(`<text class="gfs-append-faults-axis" x="${xOf(m)}" y="${BAND + 24}"${m === CHUNK ? ` text-anchor="end"` : ""}>${m}${m === CHUNK ? " MiB" : ""}</text>`);
  }
  return `<svg class="gfs-append-faults-svg" viewBox="0 0 ${W} ${H}">${parts.join("")}</svg>`;
}

export function queue(state: State, run: Run): string {
  return [0, 1]
    .map((c) => {
      const items = state.ops
        .filter((o) => o.client === c)
        .map((o) => {
          const res = run.results.find((x) => x.op === o.id);
          const what = o.kind === "append" ? `append ${o.size} MiB` : `write ${o.size} MiB at ${o.offset}`;
          const out = !res ? "" : res.status === "ok" ? `ok at ${res.offset}${res.attempts > 1 ? `, try ${res.attempts}` : ""}` : res.status === "error" ? `failed ${res.attempts}×` : "next chunk";
          return `<li><span class="gfs-append-faults-op gfs-append-faults-c${c}">${o.id}</span> ${what}<span class="gfs-append-faults-res" data-status="${res?.status ?? ""}">${out}</span></li>`;
        })
        .join("");
      return `<div class="gfs-append-faults-client"><div class="gfs-append-faults-cname">Client ${c + 1}</div><ol>${items}</ol></div>`;
    })
    .join("");
}

export function details(state: State, run: Run): string {
  const log = run.log
    .map((a) => {
      const op = `<span class="gfs-append-faults-op gfs-append-faults-c${a.client}">${a.op}${tick(a.attempt)}</span>`;
      if (a.kind === "full") return `<li>${op} does not fit: the chunk is already padded, and the client retries on the next chunk.</li>`;
      if (a.kind === "pad") return `<li>${op} does not fit: the primary pads ${a.start}–${a.end} MiB on every replica${a.failed.length ? ` (${a.failed.map((f) => `${REPLICAS[f.replica]} fails at ${f.at}`).join(", ")})` : ""}, and the client retries on the next chunk.</li>`;
      const where = `${a.kind === "append" ? "appended" : "written"} at ${a.start}–${a.end} MiB`;
      if (!a.failed.length) return `<li>${op} ${where} on all three replicas.</li>`;
      const f = a.failed.map((x) => `${REPLICA_NAME[x.replica]} fails at ${x.at} MiB${x.replica === 0 ? ", so nothing is forwarded" : ""}`).join("; ");
      const next = a.attempt >= MAX_ATTEMPTS ? "the client reports an error." : "the client retries.";
      return `<li data-tone="bad">${op} ${where}: ${f}; ${next}</li>`;
    })
    .join("");
  const reads = run.cells
    .map((cells, r) => {
      const view = readerView(state.ops, cells);
      const items = view.length
        ? view.map((v) => `<span class="gfs-append-faults-op gfs-append-faults-c${clientOf(state.ops, v.item)}${v.dup ? " gfs-append-faults-dup" : ""}">${v.item}${v.partial ? " (part)" : ""}</span>`).join(" ")
        : "nothing";
      return `<li><span class="gfs-append-faults-rlabel">${REPLICAS[r]}</span> ${items}</li>`;
    })
    .join("");
  return `<div class="gfs-append-faults-log"><div class="gfs-append-faults-sub">Serial order at the primary</div><ol>${log}</ol></div><div class="gfs-append-faults-reads"><div class="gfs-append-faults-sub">${state.preset === "append" ? "A reader of each replica, skipping padding and records that fail their checksums" : "A reader of each replica"}</div><ul>${reads}</ul></div>`;
}

const LEGEND = (["defined", "undefined", "inconsistent", "padding"] as RegionState[])
  .map((s) => `<span><i data-state="${s}"></i>${STATE_LABEL[s]}</span>`)
  .join("");

export function render(props: { preset?: unknown } = {}): string {
  const state = initialState(props.preset);
  const run = simulate(state.ops, state.faults);
  return [
    `<figure class="gfs-append-faults" data-preset="${state.preset}">`,
    `<div class="gfs-append-faults-top">`,
    `<div class="gfs-append-faults-queue" data-part="queue">${queue(state, run)}</div>`,
    `<div class="gfs-append-faults-plot"><div data-part="strips">${strips(state, run, false)}</div><div class="gfs-append-faults-legend">${LEGEND}</div></div>`,
    `</div>`,
    `<div class="gfs-append-faults-details" data-part="details" aria-live="polite">${details(state, run)}</div>`,
    `<button type="button" name="clear" disabled>Clear failures</button>`,
    `<figcaption>A simulation of one 64 MiB chunk on a primary (P) and two secondaries (A, B). Click a replica's strip, or focus it and press Enter, to make that replica fail there: it writes the mutation up to that offset and stops. Clicking again fails the next attempt there too, up to ${MAX_ATTEMPTS}. The clients' requests reach the primary alternately, a failed mutation is retried after the other client's next request, and a suffix such as ·2 marks a retry's data.</figcaption>`,
    `</figure>`,
  ].join("");
}
