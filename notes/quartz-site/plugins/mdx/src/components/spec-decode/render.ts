// Markup for the replay of recorded speculative decoding rounds. The build
// renders the figure in its default state, so the page shows real data before
// any script runs; the client redraws the same parts with these functions.
// The speedup figure in ../spec-decode-speedup reads the same model.

import { esc } from "../../shared/format";
import {
  acceptProb,
  accepts,
  domainLabel,
  domains,
  piece,
  residual,
  tokensBefore,
  tokensPerPass,
  traces,
  type Domain,
  type Position,
  type Round,
  type Trace,
} from "./model";


/** A token as a label: spaces and newlines made visible, long pieces cut. */
export function label(text: string, max = 12): string {
  let s = text.replace(/\n/g, "↵").replace(/\t/g, "⇥").replace(/ /g, "␣");
  if (s.length > max) s = s.slice(0, max - 1) + "…";
  return esc(s);
}

const num = (v: number): string => (v >= 0.995 && v < 1 ? ">.99" : v > 0 && v < 0.005 ? "<.01" : v.toFixed(2).replace(/^0/, ""));

// ---------------------------------------------------------------------------
// Replay of recorded rounds

export interface ReplayState {
  domain: Domain;
  round: number;
  /** index of the drafted position whose distributions are shown; gamma means the extra token */
  sel: number;
}

/** The position worth showing first: the rejection, or the free extra token. */
export const defaultSel = (r: Round): number => r.accepted;

export const replayDefault = (domain: Domain = "code"): ReplayState => ({ domain, round: 0, sel: defaultSel(traces[domain].rounds[0]) });

const CONTEXT_CHARS = 220;

function textPart(trace: Trace, s: ReplayState): string {
  const r = trace.rounds[s.round];
  const before = tokensBefore(trace, s.round);
  const promptLen = trace.prompt.length;
  // Walk back from the end until the context is long enough.
  let start = before.length;
  let chars = 0;
  while (start > 0 && chars < CONTEXT_CHARS) chars += piece(trace, before[--start]).length;
  const spans: string[] = [];
  if (start > 0) spans.push(`<span class="sd-ctx">…</span>`);
  for (let i = start; i < before.length; i++) {
    spans.push(`<span class="${i < promptLen ? "sd-ctx" : "sd-done"}">${esc(piece(trace, before[i]))}</span>`);
  }
  r.drafted.forEach((x, i) => {
    const cls = i < r.accepted ? "sd-kept" : i === r.accepted ? "sd-rej" : "sd-skip";
    const sel = i === s.sel ? " sd-sel" : "";
    spans.push(`<span class="sd-tok ${cls}${sel}" data-pos="${i}">${esc(piece(trace, x))}</span>`);
  });
  const fix = r.emitted[r.emitted.length - 1];
  spans.push(`<span class="sd-tok sd-new${s.sel === r.drafted.length ? " sd-sel" : ""}" data-pos="${r.drafted.length}">${esc(piece(trace, fix))}</span>`);
  return spans.join("");
}

function summaryPart(trace: Trace, s: ReplayState): string {
  const r = trace.rounds[s.round];
  const g = r.drafted.length;
  const fix = label(piece(trace, r.emitted[r.emitted.length - 1]), 16);
  const kept =
    r.accepted === g
      ? `The target kept all ${g} and added <b>${fix}</b>, sampled from its own distribution at the next position.`
      : r.accepted === 0
        ? `The target rejected the first one and put <b>${fix}</b> in its place, sampled from the residual.`
        : `The target kept the first ${r.accepted}, rejected draft ${r.accepted + 1}, and put <b>${fix}</b> in its place, sampled from the residual.`;
  const avg = tokensPerPass(trace, s.round).toFixed(2);
  return `The draft proposed ${g} tokens. ${kept} That is ${r.emitted.length} token${r.emitted.length > 1 ? "s" : ""} from one target pass${s.round > 0 ? `; ${avg} per pass over rounds 1 to ${s.round + 1}` : ""}.`;
}

function tablePart(trace: Trace, s: ReplayState): string {
  const r = trace.rounds[s.round];
  const rows = r.drafted.map((x, i) => {
    const pos: Position | undefined = r.positions[i];
    const sel = i === s.sel ? ` aria-pressed="true"` : ` aria-pressed="false"`;
    const tok = `<button type="button" class="sd-pick" data-pos="${i}"${sel}>${label(piece(trace, x))}</button>`;
    if (!pos) return `<tr class="sd-row-skip"><td>${i + 1}</td><td>${tok}</td><td colspan="4">never checked</td><td>discarded</td></tr>`;
    const ok = accepts(pos);
    return `<tr class="${ok ? "sd-row-kept" : "sd-row-rej"}"><td>${i + 1}</td><td>${tok}</td><td>${num(pos.px)}</td><td>${num(pos.qx)}</td><td>${num(acceptProb(pos.px, pos.qx))}</td><td>${num(pos.u ?? 0)}</td><td>${ok ? "kept" : "rejected"}</td></tr>`;
  });
  const fix = r.emitted[r.emitted.length - 1];
  const sel = s.sel === r.drafted.length ? ` aria-pressed="true"` : ` aria-pressed="false"`;
  rows.push(
    `<tr class="sd-row-new"><td>${r.accepted === r.drafted.length ? r.drafted.length + 1 : r.accepted + 1}</td><td><button type="button" class="sd-pick" data-pos="${r.drafted.length}"${sel}>${label(piece(trace, fix))}</button></td><td colspan="4">${r.accepted === r.drafted.length ? "sampled from q" : "sampled from the residual"}</td><td>added</td></tr>`,
  );
  return [
    `<table class="sd-table"><thead><tr><th>#</th><th>token</th><th title="draft probability of the token">p(x)</th><th title="target probability of the token">q(x)</th><th title="keep if u is below min(1, q/p)">min(1, q/p)</th><th title="uniform random draw">u</th><th></th></tr></thead>`,
    `<tbody>${rows.join("")}</tbody></table>`,
  ].join("");
}

const bar = (cls: string, v: number) => `<span class="sd-b ${cls}" style="width:${(Math.min(1, v) * 100).toFixed(1)}%"></span>`;

function distPart(trace: Trace, s: ReplayState): string {
  const r = trace.rounds[s.round];
  const g = r.drafted.length;
  const fix = r.emitted[r.emitted.length - 1];
  if (s.sel === g) {
    // The extra token after all drafts were kept: only q exists here.
    const top = r.bonus_top ?? [];
    const scale = Math.max(...top.map(([, q]) => q), 1e-9);
    const rows = top.map(
      ([t, q]) =>
        `<li${t === fix ? ` class="sd-chosen"` : ""}><span class="sd-lab">${label(piece(trace, t))}</span><span class="sd-bars">${bar("sd-q", q / scale)}</span><span class="sd-val">q ${num(q)}</span></li>`,
    );
    if (!top.length) {
      const pos = r.positions[r.accepted];
      return pos ? distPart(trace, { ...s, sel: r.accepted }) : "";
    }
    return `<p class="sd-dhead">Position ${g + 1}: every draft was kept, so the target pass already holds q for the next position. The extra token is sampled from it at no extra cost.</p><ul class="sd-dist">${rows.join("")}</ul>`;
  }
  const pos = r.positions[s.sel];
  if (!pos) {
    return `<p class="sd-dhead">Draft ${s.sel + 1} came after a rejection. The target's distribution there assumed the rejected token, so it is thrown away unchecked.</p>`;
  }
  const rejected = s.sel === r.accepted;
  const scale = Math.max(...pos.top.map(([, p, q]) => Math.max(p, q, rejected ? residual(pos, p, q) : 0)), 1e-9);
  const rows = pos.top.map(([t, p, q]) => {
    const tags = [t === pos.x ? "drafted" : "", rejected && t === fix ? "sampled" : ""].filter(Boolean).join(", ");
    const res = rejected ? bar("sd-r", residual(pos, p, q) / scale) : "";
    return `<li${t === pos.x ? ` class="sd-drafted"` : rejected && t === fix ? ` class="sd-chosen"` : ""}><span class="sd-lab">${label(piece(trace, t))}${tags ? `<small>${tags}</small>` : ""}</span><span class="sd-bars">${bar("sd-p", p / scale)}${bar("sd-q", q / scale)}${res}</span><span class="sd-val">p ${num(p)} · q ${num(q)}${rejected ? ` · r ${num(residual(pos, p, q))}` : ""}</span></li>`;
  });
  const head = rejected
    ? `Position ${s.sel + 1}: rejected because u = ${num(pos.u ?? 0)} ≥ ${num(acceptProb(pos.px, pos.qx))}. The replacement comes from the residual r ∝ max(q − p, 0), which keeps only the mass the draft under-proposed. Here the draft and target overlap by Σ min(p, q) = ${num(pos.alpha)}.`
    : `Position ${s.sel + 1}: kept because u = ${num(pos.u ?? 0)} < ${num(acceptProb(pos.px, pos.qx))}. The draft and target overlap by Σ min(p, q) = ${num(pos.alpha)} here, which is the chance this position passes.`;
  return `<p class="sd-dhead">${head}</p><ul class="sd-dist">${rows.join("")}</ul>`;
}

export interface ReplayParts {
  text: string;
  summary: string;
  table: string;
  dist: string;
  counter: string;
}

export function replayParts(s: ReplayState): ReplayParts {
  const trace = traces[s.domain];
  return {
    text: textPart(trace, s),
    summary: summaryPart(trace, s),
    table: tablePart(trace, s),
    dist: distPart(trace, s),
    counter: `Round ${s.round + 1} of ${trace.rounds.length}`,
  };
}

const segmented = (name: string, options: [string, string][], value: string) =>
  `<div class="sd-seg" role="group">${options
    .map(([v, text]) => `<button type="button" name="${name}" value="${v}" aria-pressed="${v === value}" disabled>${text}</button>`)
    .join("")}</div>`;

export function renderReplay(): string {
  const s = replayDefault();
  const p = replayParts(s);
  const legend = `<div class="sd-legend" aria-hidden="true"><span class="sd-key sd-kept">kept draft</span><span class="sd-key sd-rej">rejected draft</span><span class="sd-key sd-skip">discarded</span><span class="sd-key sd-new">target's token</span></div>`;
  return [
    `<figure class="sd sd-replay" data-domain="${s.domain}">`,
    `<div class="sd-bar">${segmented("domain", domains.map((d) => [d, domainLabel[d]]), s.domain)}`,
    `<div class="sd-step"><button type="button" name="prev" aria-label="Previous round" disabled>←</button><span data-part="counter" aria-live="polite">${p.counter}</span><button type="button" name="next" aria-label="Next round" disabled>→</button></div></div>`,
    `<pre class="sd-text" data-part="text">${p.text}</pre>`,
    legend,
    `<p class="sd-summary" data-part="summary">${p.summary}</p>`,
    `<div class="sd-scroll" data-part="table">${p.table}</div>`,
    `<div data-part="dist">${p.dist}</div>`,
    `<figcaption>Recorded rounds with draft length 4 at temperature 1, from the draft and target models trained for this note. Probabilities are the models' own; u is the uniform draw the run used. Bars are scaled to the largest value shown.</figcaption>`,
    `</figure>`,
  ].join("");
}
