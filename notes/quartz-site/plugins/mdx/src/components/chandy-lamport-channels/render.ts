// Markup for the Chandy-Lamport channels figure: three processes at the
// corners of a triangle, each directed channel drawn as a queue of transfers
// and markers ending in an arrowhead at its receiver. The queue heads (every
// item, without FIFO) deliver on click, the + at each queue's tail sends a
// transfer, and a process records its state when clicked. The readout tracks
// what the snapshot has recorded and, once every process has recorded, checks
// it as a cut. The client redraws from these functions after every action.

import { esc } from "../../shared/format";
import { CHANNELS, PROCS, TOTAL, amountAt, canDeliver, canRecord, canSend, chan, complete, inFlight, initial, snapshot, started, type State } from "./model";

export const W = 500;
export const H = 404;
const R = 38;
export const CENTERS: [number, number][] = [
  [250, 56],
  [62, 346],
  [438, 346],
];
const OFFSET = 15;
const STEP = 31;
const ITEM_R = 13.5;
const MAX_SHOWN = 7;

const P = (i: number): string => `P${i + 1}`;

interface Geometry {
  /** Unit vector along the channel and its right-hand normal. */
  ux: number;
  uy: number;
  start: [number, number];
  end: [number, number];
}

export function geometry(ch: number): Geometry {
  const [from, to] = CHANNELS[ch];
  const [x1, y1] = CENTERS[from];
  const [x2, y2] = CENTERS[to];
  const len = Math.hypot(x2 - x1, y2 - y1);
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const nx = -uy * OFFSET;
  const ny = ux * OFFSET;
  return {
    ux,
    uy,
    start: [x1 + ux * (R + 12) + nx, y1 + uy * (R + 12) + ny],
    end: [x2 - ux * (R + 6) + nx, y2 - uy * (R + 6) + ny],
  };
}

/** Where the k-th item from the head of channel ch is drawn. */
export function itemAt(ch: number, k: number): [number, number] {
  const g = geometry(ch);
  const d = 14 + ITEM_R + k * STEP;
  return [g.end[0] - g.ux * d, g.end[1] - g.uy * d];
}

export function svg(s: State, live: boolean): string {
  const tab = (on: boolean) => (live && on ? `tabindex="0"` : `tabindex="-1" aria-disabled="true"`);
  const p: string[] = [];
  CHANNELS.forEach((_, ch) => {
    const g = geometry(ch);
    const rec = s.channels[ch];
    const cls = `chandy-lamport-channels-chan${rec.open ? " chandy-lamport-channels-open" : ""}`;
    const [ex, ey] = g.end;
    const head = `M${ex} ${ey}L${ex - g.ux * 9 - g.uy * 5} ${ey - g.uy * 9 + g.ux * 5}L${ex - g.ux * 9 + g.uy * 5} ${ey - g.uy * 9 - g.ux * 5}Z`;
    p.push(`<g class="${cls}"><line x1="${g.start[0]}" y1="${g.start[1]}" x2="${ex - g.ux * 6}" y2="${ey - g.uy * 6}"/><path d="${head}"/></g>`);
  });
  CHANNELS.forEach(([from, to], ch) => {
    const q = s.queues[ch];
    const shown = q.slice(0, MAX_SHOWN);
    shown.forEach((it, k) => {
      const [x, y] = itemAt(ch, k);
      const ok = canDeliver(s, ch, k);
      const isMarker = it.kind === "marker";
      const m = it.kind === "money" ? s.msgs[it.msg] : null;
      const what = isMarker ? `marker from ${P(from)} to ${P(to)}` : `transfer of ${m!.amount} from ${P(from)} to ${P(to)}`;
      const cls = `chandy-lamport-channels-item${isMarker ? " chandy-lamport-channels-marker" : ""}${m?.afterRecord ? " chandy-lamport-channels-late" : ""}${ok ? " chandy-lamport-channels-ready" : ""}`;
      const shape = isMarker
        ? `<rect x="${x - 11}" y="${y - 11}" width="22" height="22" rx="2" transform="rotate(45 ${x} ${y})"/><text x="${x}" y="${y + 5}">M</text>`
        : `<circle cx="${x}" cy="${y}" r="${ITEM_R}"/><text x="${x}" y="${y + 5}">${m!.amount}</text>`;
      p.push(
        `<g class="${cls}" data-ch="${ch}" data-index="${k}" role="button" ${tab(ok)} aria-label="${esc(`Deliver ${what}`)}"><title>${esc(ok ? `Deliver ${what}` : `${what}, not at the head of the queue`)}</title>${shape}</g>`,
      );
    });
    if (q.length > MAX_SHOWN) {
      const [x, y] = itemAt(ch, MAX_SHOWN);
      p.push(`<text class="chandy-lamport-channels-more" x="${x}" y="${y + 4}">+${q.length - MAX_SHOWN}</text>`);
    }
    // The send button at the tail of the queue.
    const g = geometry(ch);
    const ok = canSend(s, from, to);
    p.push(
      `<g class="chandy-lamport-channels-send" data-from="${from}" data-to="${to}" role="button" ${tab(ok)} aria-label="${P(from)} sends ${amountAt(s.draws)} to ${P(to)}"><title>${P(from)} sends ${amountAt(s.draws)} to ${P(to)}</title><circle cx="${g.start[0]}" cy="${g.start[1]}" r="9"/><path d="M${g.start[0] - 4.5} ${g.start[1]}h9M${g.start[0]} ${g.start[1] - 4.5}v9"/></g>`,
    );
  });
  for (let i = 0; i < PROCS; i++) {
    const [x, y] = CENTERS[i];
    const rec = s.recorded[i];
    const ok = canRecord(s, i);
    const label = rec ? `${P(i)}, recorded ${rec.balance}` : `${P(i)}: record state${started(s) ? "" : " and start a snapshot"}`;
    p.push(
      `<g class="chandy-lamport-channels-proc${rec ? " chandy-lamport-channels-done" : ""}" data-proc="${i}" role="button" ${tab(ok)} aria-label="${esc(label)}"><title>${esc(label)}</title>` +
        `<circle cx="${x}" cy="${y}" r="${R}"/><text class="chandy-lamport-channels-pname" x="${x}" y="${y - 6}">${P(i)}</text><text class="chandy-lamport-channels-bal" x="${x}" y="${y + 15}">${s.balances[i]}</text>` +
        (rec ? `<text class="chandy-lamport-channels-rec" x="${x}" y="${y + (i === 0 ? -R - 8 : R + 20)}">recorded ${rec.balance}</text>` : "") +
        `</g>`,
    );
  }
  const desc = `Three processes holding ${s.balances.join(", ")}; ${s.queues.flat().length} items in their channels.`;
  return `<svg class="chandy-lamport-channels-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(desc)}">${p.join("")}</svg>`;
}

export function readout(s: State): string {
  const out: string[] = [];
  const rows = s.recorded
    .map((r, i) => {
      const incoming = [...Array(PROCS).keys()]
        .filter((j) => j !== i)
        .map((j) => {
          const c = s.channels[chan(j, i)];
          const amounts = c.msgs.map((id) => s.msgs[id].amount).join(" + ");
          const state = !r ? "" : c.done ? (amounts || "empty") : `${amounts ? `${amounts}, ` : ""}recording`;
          return `<span class="chandy-lamport-channels-cs">${P(j)}→${P(i)}: ${state || "–"}</span>`;
        })
        .join(" ");
      return `<tr><th scope="row">${P(i)}</th><td>${s.balances[i]}</td><td>${r ? r.balance : "–"}</td><td>${incoming}</td></tr>`;
    })
    .join("");
  out.push(
    `<table class="chandy-lamport-channels-table"><thead><tr><th scope="col">Process</th><th scope="col">Balance</th><th scope="col">Recorded</th><th scope="col">Recorded channel state</th></tr></thead><tbody>${rows}</tbody></table>`,
  );
  const snap = snapshot(s);
  if (!started(s)) {
    out.push(`<p class="chandy-lamport-channels-line">No snapshot yet. Balances ${s.balances.reduce((a, b) => a + b, 0)} + in flight ${inFlight(s)} = ${TOTAL}.</p>`);
  } else if (!snap || !complete(s)) {
    const waiting = s.channels.filter((c) => !c.done).length;
    out.push(`<p class="chandy-lamport-channels-line">Snapshot in progress: ${s.recorded.filter((r) => r).length} of ${PROCS} processes recorded, ${waiting} channel${waiting === 1 ? "" : "s"} still waiting for a marker.</p>`);
    if (snap && snap.orphans.length) out.push(orphanLine(s, snap.orphans));
  } else {
    const good = snap.total === TOTAL && snap.consistent;
    out.push(
      `<p class="chandy-lamport-channels-line" data-tone="${good ? "good" : "bad"}"><strong>Snapshot complete:</strong> recorded balances ${snap.balances} + channel states ${snap.channels} = ${snap.total}; the system holds ${TOTAL}.</p>`,
    );
    if (snap.orphans.length) out.push(orphanLine(s, snap.orphans));
    if (snap.missed.length) {
      const which = snap.missed.map((id) => `${s.msgs[id].amount} from ${P(s.msgs[id].from)} to ${P(s.msgs[id].to)}`).join("; ");
      out.push(`<p class="chandy-lamport-channels-line" data-tone="bad">Missing: ${which}. ${snap.missed.length > 1 ? "Each" : "It"} left its sender before the sender recorded and reached its receiver after the marker closed that channel, so no recorded balance or channel state holds ${snap.missed.length > 1 ? "them" : "it"}.</p>`);
    }
    if (snap.phantom.length) {
      const which = snap.phantom.map((id) => `${s.msgs[id].amount} from ${P(s.msgs[id].from)} to ${P(s.msgs[id].to)}`).join("; ");
      out.push(`<p class="chandy-lamport-channels-line" data-tone="bad">Counted twice: ${which}. ${snap.phantom.length > 1 ? "Each was" : "It was"} sent after its sender recorded, overtook the marker and was recorded as channel state, while the sender's recorded balance still holds ${snap.phantom.length > 1 ? "them" : "it"}.</p>`);
    }
    if (good) out.push(`<p class="chandy-lamport-channels-line">The recorded cut is consistent: every transfer received inside it was sent inside it.</p>`);
  }
  return out.join("");
}

function orphanLine(s: State, ids: number[]): string {
  const which = ids.map((id) => `${P(s.msgs[id].to)} received ${s.msgs[id].amount} from ${P(s.msgs[id].from)} before recording, but ${P(s.msgs[id].from)} sent it after recording`).join("; ");
  return `<p class="chandy-lamport-channels-line" data-tone="bad">Inconsistent cut: ${which}. ${ids.length > 1 ? "Each such transfer is" : "That transfer is"} counted twice.</p>`;
}

export function controls(s: State, live: boolean): string {
  const dis = live ? "" : " disabled";
  return `<label class="chandy-lamport-channels-check"><input type="checkbox" name="fifo"${s.fifo ? " checked" : ""}${dis}> FIFO channels</label><button type="button" name="reset"${dis}>Start over</button>`;
}

export interface Props {
  fifo?: string;
}

export function render(props: Props = {}): string {
  const fifo = props.fifo !== "off";
  const s = initial(fifo);
  return [
    `<figure class="chandy-lamport-channels" data-fifo="${fifo ? "on" : "off"}">`,
    `<div class="chandy-lamport-channels-plot" data-part="plot">${svg(s, false)}</div>`,
    `<div class="chandy-lamport-channels-controls" data-part="controls">${controls(s, false)}</div>`,
    `<div class="chandy-lamport-channels-readout" data-part="readout" aria-live="polite">${readout(s)}</div>`,
    `<figcaption>Simulation with the reader as scheduler. Click a process to have it record its state, a + at the tail of a channel to send the next transfer on it, and a highlighted message to deliver it; without FIFO channels any message can be delivered. Diamonds are markers; red-ringed transfers were sent after their sender recorded; a dashed channel is being recorded by its receiver. The ${TOTAL} units never change.</figcaption>`,
    `</figure>`,
  ].join("");
}
