// Markup: above, a row for each client over 60 ms, coloured by what its
// request is doing. Below, the picked parts of those rows, piled up.

import { FROM, MAX, PICKS, SHOWN, pile, simulate, type Kind, type Pick, type Run } from "./model.ts";

export const START = { clients: 4, workers: 2, pick: "workers" as Pick };
export interface State { clients: number; workers: number; pick: Pick }

const KEY: [Kind, string][] = [
  ["think", "client thinking"],
  ["cpu-wait", "waiting for the CPU"],
  ["cpu", "on the CPU"],
  ["io-wait", "waiting for an I/O worker"],
  ["io", "with an I/O worker"],
];
const LABELS: [Pick, string][] = [
  ["workers", "the I/O workers"],
  ["stage", "the I/O stage and its queue"],
  ["cpu", "the CPU"],
  ["server", "the server"],
  ["all", "the server and its clients"],
];

const rect = (kind: Kind, x: number, w: number, y: number, h: number, extra = ""): string => `<rect class="llb-${kind}${extra}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h}"/>`;

const EMPTY = Array.from({ length: MAX }, (_, c) => `<rect class="llb-empty" x="0" y="${c + 0.1}" width="${SHOWN}" height="0.8"/>`).join("");

export function rowsSvg(run: Run, pick: Pick): string {
  const clients = new Set(run.pieces.map((p) => p.client)).size;
  // A place for every client that could be added; cleared under those that are there, so dimmed parts look alike.
  return `${EMPTY}<rect class="llb-paper" x="0" y="0" width="${SHOWN}" height="${clients}"/>${run.pieces
    .map((p) => {
      const from = Math.max(FROM, p.from) - FROM;
      const to = Math.min(FROM + SHOWN, p.to) - FROM;
      return rect(p.kind, from, to - from, p.client + 0.1, 0.8, PICKS[pick].includes(p.kind) ? "" : " llb-dim");
    })
    .join("")}`;
}

export function pileSvg(run: Run, pick: Pick): string {
  return pile(run.pieces, pick)
    .flatMap((s) => {
      let y = MAX;
      return s.heights.map((h) => rect(h.kind, s.from - FROM, s.to - s.from, (y -= h.n), h.n));
    })
    .join("");
}

/** The height no pile of this boundary can pass, or never leaves. */
export function limit(s: State): { at: number; label: string } | null {
  if (s.pick === "workers") return { at: s.workers, label: `${s.workers} workers` };
  if (s.pick === "cpu") return { at: 1, label: "1 worker" };
  if (s.pick === "all") return { at: s.clients, label: `${s.clients} client${s.clients > 1 ? "s" : ""}` };
  return null;
}

export function limitHtml(s: State): string {
  const l = limit(s);
  return l ? `<u class="llb-limit" style="bottom:${((100 * l.at) / MAX).toFixed(2)}%"><b>${l.label}</b></u>` : "";
}

/** Says what the empty rows are for. */
export function roomHtml(clients: number): string {
  const free = MAX - clients;
  return free > 1 ? `<span class="llb-room" style="top:${((100 * (clients + free / 2)) / MAX).toFixed(2)}%">room for ${free} more clients</span>` : "";
}

export function lawHtml(run: Run, pick: Pick): string {
  const m = run.measured[pick];
  return `<b>${m.count.toFixed(2)}</b> inside on average = ${Math.round(m.rate)}/s × ${m.time.toFixed(1)} ms`;
}

const radio = (name: string, value: string | number, label: string, on: boolean): string => `<label><input type="radio" name="${name}" value="${value}"${on ? " checked" : ""} disabled> ${label}</label>`;

export function render(): string {
  const run = simulate(START.clients, START.workers);
  return `<div class="llb-set">
<label class="llb-slide"><span>Clients <output data-part="count">${START.clients}</output></span><input type="range" name="clients" min="1" max="${MAX}" value="${START.clients}" disabled></label>
<fieldset data-part="workers"><legend>I/O workers</legend>${[2, 4].map((n) => radio("llb-workers", n, String(n), n === START.workers)).join("")}</fieldset>
</div>
<p class="llb-key">${KEY.map(([k, t]) => `<span><i class="llb-${k}"></i>${t}</span>`).join("")}<span>faded: not in the pile below</span></p>
<div class="llb-rows"><svg viewBox="0 0 ${SHOWN} ${MAX}" preserveAspectRatio="none" role="img" aria-label="One row for each client over 60 ms" data-part="rows">${rowsSvg(run, START.pick)}</svg><div data-part="room">${roomHtml(START.clients)}</div></div>
<fieldset class="llb-picks" data-part="picks"><legend>Pile up the time spent inside</legend>${LABELS.map(([p, t]) => radio("llb-pick", p, t, p === START.pick)).join("")}</fieldset>
<div class="llb-pile"><svg viewBox="0 0 ${SHOWN} ${MAX}" preserveAspectRatio="none" role="img" aria-label="How many are inside the picked part at each moment" data-part="pile">${pileSvg(run, START.pick)}</svg><div data-part="limit">${limitHtml(START)}</div></div>
<div class="llb-axis" aria-hidden="true"><span>0</span><span>${SHOWN} ms</span></div>
<p class="llb-law" data-part="law" aria-live="polite">${lawHtml(run, START.pick)}</p>
<p class="llb-note">A simulation with exponential times, whose means are the test server's: ${"2.14 ms of CPU, 5.14 ms of I/O and 10.55 ms of thinking"}. The averages cover a simulated minute.</p>`;
}
