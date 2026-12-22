// Markup for the FSDP2 replay: buttons for reshard_after_forward and the
// prefetch mode, a slider over the recorded events of one training step, a
// row with the state of each FSDP unit, a sentence for the current event, and
// a step chart of the parameter memory FSDP held (unsharded parameters plus
// flat all-gather buffers) with the closed-form peak drawn across it. The
// build renders the finished figure at the step's peak; client.ts redraws on
// input.

import { esc } from "../../shared/format";
import {
  blockCount,
  configKey,
  describe,
  events,
  formulaText,
  peakFormula,
  peakOf,
  PREFETCH,
  replay,
  RESHARD,
  TRACE,
  type Prefetch,
  type Reshard,
  type Snapshot,
} from "./model";

export interface Props {
  reshard?: string;
  prefetch?: string;
  caption?: string;
}

export interface State {
  reshard: Reshard;
  prefetch: Prefetch;
  /** event index; -1 means the step's peak */
  at: number;
}

export function stateFrom(props: Props): State {
  const r = (RESHARD as readonly string[]).includes(String(props.reshard)) ? (props.reshard as Reshard) : "true";
  const p = (PREFETCH as readonly string[]).includes(String(props.prefetch)) ? (props.prefetch as Prefetch) : "default";
  return { reshard: r, prefetch: p, at: -1 };
}

const cache = new Map<string, Snapshot[]>();
export function snapshots(r: Reshard, p: Prefetch): Snapshot[] {
  const k = configKey(r, p);
  let s = cache.get(k);
  if (!s) cache.set(k, (s = replay(events(r, p))));
  return s;
}

export function resolveIndex(s: State): number {
  const snaps = snapshots(s.reshard, s.prefetch);
  if (s.at < 0) return peakOf(snaps).index;
  return Math.min(s.at, snaps.length - 1);
}

const KiB = (b: number) => `${(b / 1024).toFixed(1)} KiB`;
const unitLabel = (u: string) => (u === "root" ? "root" : `block ${u.split(".")[1]}`);
const STATUS_TEXT = { sharded: "sharded", gathering: "all-gather", buffered: "flat buffer", unsharded: "unsharded" } as const;

export function unitsHtml(snap: Snapshot): string {
  return snap.units
    .map((u) => {
      const comp = u.computing ? `<span class="fr-comp">${u.computing === "forward" ? "F" : "B"}</span>` : "";
      const buf = u.buffer && u.status !== "gathering" ? ` + ${KiB(u.buffer)} flat` : "";
      const size = TRACE.units[u.unit];
      const title = `${unitLabel(u.unit)} (${size.toLocaleString("en-US")} bytes unsharded): ${STATUS_TEXT[u.status]}${u.buffer ? `, flat buffer ${u.buffer.toLocaleString("en-US")} bytes` : ""}${u.computing ? `, ${u.computing} compute` : ""}`;
      return `<div class="fr-unit fr-${u.status}${u.computing ? " fr-active" : ""}" title="${esc(title)}"><span class="fr-uname">${unitLabel(u.unit)}${comp}</span><span class="fr-ustat">${STATUS_TEXT[u.status]}${buf}</span></div>`;
    })
    .join("");
}

export function statusHtml(s: State, snaps: Snapshot[], i: number): string {
  const snap = snaps[i];
  const flight = snap.inFlight ? `${snap.inFlight.op} of ${unitLabel(snap.inFlight.unit)} in flight` : "no collective in flight";
  return `<p class="fr-event"><span class="fr-idx">Event ${i + 1} of ${snaps.length}, ${snap.phase}</span> ${esc(describe(snap))}</p><p class="fr-flight">${flight}. Held: ${KiB(snap.unshardedBytes)} unsharded + ${KiB(snap.bufferBytes)} flat buffers = ${snap.held.toLocaleString("en-US")} bytes.</p>`;
}

/** The step chart of held bytes per event, scaled to the largest peak of all six configurations. */
export function chartHtml(s: State, snaps: Snapshot[], i: number): string {
  const W = 640;
  const H = 170;
  const padL = 4;
  const padT = 8;
  const top = Math.max(...RESHARD.flatMap((r) => PREFETCH.map((p) => peakOf(snapshots(r, p)).held)));
  const n = snaps.length;
  const x = (k: number) => padL + (k / n) * (W - padL);
  const y = (b: number) => padT + (1 - b / top) * (H - padT);
  const area = (f: (sn: Snapshot) => number) => {
    let d = `M${x(0).toFixed(1)} ${y(0).toFixed(1)}`;
    snaps.forEach((sn, k) => {
      d += ` L${x(k).toFixed(1)} ${y(f(sn)).toFixed(1)} L${x(k + 1).toFixed(1)} ${y(f(sn)).toFixed(1)}`;
    });
    return d + ` L${x(n).toFixed(1)} ${y(0).toFixed(1)} Z`;
  };
  const Ur = TRACE.units.root;
  const Ub = TRACE.units["blocks.0"];
  const formula = peakFormula(s.reshard, s.prefetch, Ur, Ub, blockCount());
  const peak = peakOf(snaps);
  const loss = snaps.findIndex((sn) => sn.kind === "loss");
  const yf = y(formula).toFixed(1);
  return `<svg class="fr-svg" viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="Bytes held per event; peak ${peak.held.toLocaleString("en-US")} bytes, closed form ${formula.toLocaleString("en-US")} bytes">
<path class="fr-a-total" d="${area((sn) => sn.held)}"/>
<path class="fr-a-un" d="${area((sn) => sn.unshardedBytes)}"/>
<line class="fr-formula" x1="${padL}" x2="${W}" y1="${yf}" y2="${yf}"/>
<text class="fr-ftext" x="${W - 4}" y="${(Number(yf) - 4).toFixed(1)}" text-anchor="end">${esc(formulaText(s.reshard, s.prefetch))} = ${KiB(formula)}</text>
<line class="fr-phase" x1="${x(loss).toFixed(1)}" x2="${x(loss).toFixed(1)}" y1="${padT}" y2="${H}"/>
<text class="fr-ptext" x="${(x(loss) - 4).toFixed(1)}" y="${H + 14}" text-anchor="end">forward</text>
<text class="fr-ptext" x="${(x(loss) + 4).toFixed(1)}" y="${H + 14}">backward</text>
<rect class="fr-cursor" x="${x(i).toFixed(1)}" y="${padT}" width="${Math.max(1, x(i + 1) - x(i)).toFixed(1)}" height="${H - padT}"/>
<line class="fr-base" x1="${padL}" x2="${W}" y1="${H}" y2="${H}"/>
</svg>`;
}

export function statsHtml(s: State, snaps: Snapshot[]): string {
  const Ur = TRACE.units.root;
  const Ub = TRACE.units["blocks.0"];
  const peak = peakOf(snaps);
  const formula = peakFormula(s.reshard, s.prefetch, Ur, Ub, blockCount());
  const ags = snaps.filter((sn) => sn.kind === "ag_start").length;
  const rss = snaps.filter((sn) => sn.kind === "rs_start").length;
  return `<table class="fr-stats"><tbody>
<tr><th scope="row">Recorded peak</th><td>${peak.held.toLocaleString("en-US")} bytes (event ${peak.index + 1})</td></tr>
<tr><th scope="row">Closed form</th><td>${formula.toLocaleString("en-US")} bytes</td></tr>
<tr><th scope="row">Collectives</th><td>${ags} all-gathers, ${rss} reduce-scatters</td></tr>
</tbody></table>`;
}

function group(name: string, label: string, options: readonly string[], current: string, interactive: boolean, text: (o: string) => string): string {
  const buttons = options
    .map((o) => `<button type="button" name="${name}" value="${o}" aria-pressed="${o === current}"${interactive ? "" : " disabled"}>${text(o)}</button>`)
    .join("");
  return `<div class="fr-group" role="group" aria-label="${esc(label)}"><span class="fr-glabel">${label}</span>${buttons}</div>`;
}

export function controlsHtml(s: State, i: number, n: number, interactive: boolean): string {
  const dis = interactive ? "" : " disabled";
  return `${group("reshard", "reshard_after_forward", RESHARD, s.reshard, interactive, (o) => (o === "true" ? "True" : "False"))}
${group("prefetch", "Prefetch", PREFETCH, s.prefetch, interactive, (o) => (o === "off" ? "off" : o === "default" ? "default" : "explicit"))}
<div class="fr-step"><button type="button" name="prev" aria-label="Previous event"${dis}>&#8249;</button><label class="fr-slider"><span>Event <output name="at">${i + 1}</output></span><input type="range" name="at" min="1" max="${n}" step="1" value="${i + 1}"${dis}></label><button type="button" name="next" aria-label="Next event"${dis}>&#8250;</button><button type="button" name="peak"${dis}>Peak</button></div>`;
}

export function bodyHtml(s: State): { units: string; status: string; chart: string; stats: string; i: number; n: number } {
  const snaps = snapshots(s.reshard, s.prefetch);
  const i = resolveIndex(s);
  return { units: unitsHtml(snaps[i]), status: statusHtml(s, snaps, i), chart: chartHtml(s, snaps, i), stats: statsHtml(s, snaps), i, n: snaps.length };
}

export function render(props: Props): string {
  const s = stateFrom(props);
  const b = bodyHtml(s);
  return `<figure class="fr" data-state="${esc(JSON.stringify(s))}">
<div class="fr-controls" data-part="controls">${controlsHtml(s, b.i, b.n, false)}</div>
<div class="fr-units" data-part="units">${b.units}</div>
<div class="fr-status" data-part="status" aria-live="polite">${b.status}</div>
<div class="fr-chart" data-part="chart">${b.chart}</div>
<div class="fr-legend" aria-hidden="true"><span class="fr-key fr-k-un"></span>unsharded parameters <span class="fr-key fr-k-buf"></span>flat all-gather buffers <span class="fr-key fr-k-f"></span>closed-form peak</div>
<div data-part="stats">${b.stats}</div>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
