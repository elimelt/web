// Markup for the shuffle-join stepper. The build renders the starting state
// with the controls disabled; the client redraws the parts from these
// functions after each step or change of join key.

import { esc } from "../../shared/format";
import { DATA, DIM_NAME, explain, MODES, R, reserve, STEP_TITLES, STEPS, trace, type Mode, type Rec, type Trace } from "./model";

export interface Props {
  mode?: unknown;
}

export const startMode = (m: unknown): Mode => (MODES.includes(m as Mode) ? (m as Mode) : "tailnum");

const fmt = (n: number): string => n.toLocaleString("en-US");

function sub(t: Trace, rec: Rec): string {
  // A dimension row carries its full description and a short one; the CSS picks by column width.
  if (rec.tag === 0) return `<span class="sj-long">${esc(rec.label)}</span><span class="sj-short">${esc(rec.short)}</span>`;
  // In carrier mode the key is already the airline code, so show only the flight number.
  return `<span>${esc(t.mode === "carrier" ? rec.label.split(" ")[1] : rec.label.replace(" ", ""))}</span>`;
}

function chip(t: Trace, rec: Rec, colored: boolean): string {
  const kind = rec.tag === 0 ? `${DIM_NAME[t.mode].row} row (${rec.label})` : `flight ${rec.label}`;
  const where = colored ? `, reducer ${rec.part}` : "";
  return `<li class="sj-rec ${rec.tag === 0 ? "sj-d" : "sj-f"}"${colored ? ` data-p="${rec.part}"` : ""} title="${esc(`${kind}, key ${rec.key}${where}`)}"><b>${esc(rec.key)}</b> ${sub(t, rec)}</li>`;
}

const list = (t: Trace, recs: Rec[], colored: boolean): string => `<ul class="sj-list">${recs.map((r) => chip(t, r, colored)).join("")}</ul>`;

function group(label: string, body: string, p?: number): string {
  return `<div class="sj-group"${p === undefined ? "" : ` data-p="${p}"`}><span class="sj-gl">${esc(label)}</span>${body}</div>`;
}

export function maps(t: Trace, step: number): string {
  const names = ["Map 1 · flights 1–4", "Map 2 · flights 5–8", `Map 3 · ${DIM_NAME[t.mode].table}`];
  return names
    .map((name, m) => {
      let body: string;
      if (step < 2) body = list(t, t.splits[m], step >= 1);
      else
        body = t.maps[m]
          .map((run, p) => (run.length ? group(`for R${p}`, list(t, run, true), p) : ""))
          .join("");
      return `<section class="sj-col" aria-label="${esc(name)}"><h4>${esc(name)}</h4><div class="sj-body">${body}</div></section>`;
    })
    .join("");
}

export function reducers(t: Trace, step: number): string {
  const out: string[] = [];
  for (let p = 0; p < R; p++) {
    let body: string;
    let count = "";
    if (step < 3) body = `<p class="sj-wait">waiting for map output</p>`;
    else if (step === 3) {
      body = t.maps
        .map((runs, m) => (runs[p].length ? group(`from map ${m + 1}`, list(t, runs[p], true)) : ""))
        .join("") || `<p class="sj-wait">no records</p>`;
      count = ` · ${t.merged[p].length}`;
    } else if (step === 4) {
      body = t.merged[p].length ? list(t, t.merged[p], true) : `<p class="sj-wait">no records</p>`;
      count = ` · ${t.merged[p].length}`;
    } else {
      const rows = t.outputs[p];
      body = rows.length
        ? `<ul class="sj-list">${rows
            .map(
              (j) =>
                `<li class="sj-rec sj-out" data-p="${p}" title="${esc(`flight ${j.flight.label} joined with ${j.dim.label}`)}"><b>${esc(j.flight.label.replace(" ", ""))}</b> <span class="sj-short">${esc(j.dim.short)}</span></li>`,
            )
            .join("")}</ul>`
        : `<p class="sj-wait">no output</p>`;
      count = ` · ${rows.length} out`;
    }
    out.push(`<section class="sj-col sj-red" data-p="${p}" aria-label="Reducer ${p}"><h4><i aria-hidden="true"></i><span><span class="sj-hl">Reducer ${p}</span><span class="sj-hs">R${p}</span>${count}</span></h4><div class="sj-body">${body}</div></section>`);
  }
  return out.join("");
}

export function explainHtml(t: Trace, step: number): string {
  return `<b>${esc(STEP_TITLES[step])}.</b> ${esc(explain(t, step))}`;
}

export const stepLabel = (step: number): string => `Step ${step + 1} of ${STEPS}`;

export function full(mode: Mode): string {
  const m = DATA.measured[mode];
  const max = Math.max(...m.reducers.map((r) => r.records));
  const dims = mode === "tailnum" ? `${fmt(DATA.planes_total)} planes` : `${fmt(DATA.airlines_total)} airlines`;
  const rows = m.reducers
    .map((r, p) => {
      const w = ((100 * r.records) / max).toFixed(1);
      const label = `Reducer ${p}: ${fmt(r.records)} records, median ${Math.round(r.ms)} ms (range ${Math.round(r.ms_min)} to ${Math.round(r.ms_max)})`;
      return `<div class="sj-row" data-p="${p}" role="listitem" aria-label="${esc(label)}"><span class="sj-rl">R${p}</span><span class="sj-track"><span class="sj-fill" style="width:${w}%"></span></span><span class="sj-rv">${fmt(r.records)} · ${Math.round(r.ms)} ms</span></div>`;
    })
    .join("");
  return `<p class="sj-fh">All ${fmt(DATA.flights_total)} flights and ${dims}, 4 reducers: records per reduce task and median task time (measured, ${m.runs} runs)</p><div role="list">${rows}</div>`;
}

/** The column heights reserved for a mode, so stepping never changes the figure's height. */
export const reserveStyle = (mode: Mode): string => {
  const r = reserve(mode);
  return `--sj-map-rows:${r.map};--sj-map-heads:${r.mapHeads};--sj-red-rows:${r.reduce};--sj-red-heads:${r.reduceHeads}`;
};

/** Legend chips use a key of the current mode's kind, as the record chips do. */
export function legend(mode: Mode): string {
  const k = mode === "carrier" ? "UA" : "N1";
  return `<span class="sj-key sj-f"><b>${k}</b> flight</span><span class="sj-key sj-d"><b>${k}</b> ${esc(DIM_NAME[mode].row)} row</span><span class="sj-key sj-out"><b>UA1</b> joined row</span><span class="sj-sw"><i data-p="0"></i><i data-p="1"></i><i data-p="2"></i><i data-p="3"></i> reducer 0–3</span>`;
}

export function modeButtons(mode: Mode): string {
  return MODES.map((m) => `<button type="button" name="mode" value="${m}" aria-pressed="${m === mode}" disabled>${esc(DIM_NAME[m].key)}</button>`).join("");
}

export function render(props: Props = {}): string {
  const mode = startMode(props.mode);
  const t = trace(mode);
  return `<figure class="sj" data-mode="${mode}" aria-label="Reduce-side join of eight flights through map, sort, shuffle, merge and reduce" style="${reserveStyle(mode)}">
<div class="sj-bar">
<div class="sj-modes" role="group" aria-label="Join key"><span class="sj-ml">Join on</span><span class="sj-mb" data-part="modes">${modeButtons(mode)}</span></div>
<div class="sj-nav"><button type="button" name="back" disabled>Back</button><output name="step" data-part="step">${stepLabel(0)}</output><button type="button" name="next" disabled>Next</button></div>
</div>
<p class="sj-explain" data-part="explain" aria-live="polite">${explainHtml(t, 0)}</p>
<div class="sj-stage">
<div class="sj-maps" data-part="maps">${maps(t, 0)}</div>
<div class="sj-arrow" aria-hidden="true">shuffle ↓</div>
<div class="sj-reds" data-part="reds">${reducers(t, 0)}</div>
</div>
<div class="sj-legend" data-part="legend" aria-hidden="true">${legend(mode)}</div>
<div class="sj-full" data-part="full">${full(mode)}</div>
<figcaption>The first eight flights of the nycflights13 dataset (1 January 2013) joined with the planes table on tail number or with the airlines table on carrier code, with 4 reducers and the partition Hadoop's default HashPartitioner computes for each key. The bars replay the same job measured on the whole dataset.</figcaption>
</figure>`;
}
