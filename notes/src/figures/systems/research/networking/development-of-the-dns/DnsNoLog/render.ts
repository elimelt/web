// Markup: what to cache, two bars on one scale, and the log itself.

import { HOURS, LOG, NO, OPENING, YES, asked, atTheTop, keepOf, lookups, share, type Count, type Keep, type Row } from "./model.ts";

const END = HOURS * 60;
const ALL = lookups();
const TOTAL = ALL.yes + ALL.no;

const choice = (name: string, words: string, options: readonly (readonly [number, string])[], on: number) =>
  `<fieldset class="dn-choice"><legend class="dn-words">${words}</legend>${options
    .map(([v, t]) => `<label class="dn-option"><input class="dn-radio" type="radio" name="${name}" value="${v}"${v === on ? " checked" : ""} disabled><span>${t}</span></label>`)
    .join("")}</fieldset>`;

const bar = (c: Count) =>
  `<span class="dn-bar"><i class="dn-part dn-yes" style="width:${((100 * c.yes) / TOTAL).toFixed(2)}%"></i><i class="dn-part dn-no" style="width:${((100 * c.no) / TOTAL).toFixed(2)}%"></i></span>`;

export function barsHtml(keep: Keep): string {
  const top = atTheTop(keep);
  const row = (what: string, c: Count) =>
    `<div><p class="dn-count"><span>${what}</span> <b>${c.yes + c.no}</b>, of which <b class="dn-red">${c.no} for names that don’t exist: ${share(c)}%</b></p>${bar(c)}</div>`;
  return row("Lookups at the site:", ALL) + row("Queries to the root:", top);
}

function strip(row: Row, keep: Keep): string {
  const k = keepOf(row, keep);
  const sent = asked(row.at, k);
  const kept = k === 0 ? "" : sent.map((t) => `<rect class="dn-kept" x="${t}" y="0" width="${Math.min(k, END - t)}" height="16" opacity="0.24"/>`).join("");
  const out = new Set(sent);
  const mark = (t: number) => `<path class="${out.has(t) ? "dn-out" : "dn-hit"}" d="M${t} ${out.has(t) ? "0V16" : "5V11"}"/>`;
  return `<svg class="dn-strip" viewBox="0 0 ${END} 16" preserveAspectRatio="none" aria-hidden="true">${kept}${row.at.map(mark).join("")}</svg>`;
}

export function logHtml(keep: Keep): string {
  const rows = (exists: boolean) =>
    LOG.filter((r) => r.exists === exists)
      .map((r) => `<div class="dn-row ${exists ? "dn-good" : "dn-bad"}"><span class="dn-label">${r.name}</span>${strip(r, keep)}</div>`)
      .join("");
  return `${rows(true)}<p class="dn-group">Names that don’t exist</p>${rows(false)}
<div class="dn-row dn-axis" aria-hidden="true"><div class="dn-days"><span class="dn-day">Monday</span><span class="dn-day dn-tuesday">Tuesday</span></div></div>`;
}

export function render(): string {
  return `<div class="dn-keep">${choice("yes", "Cache a domain’s name servers for", YES, OPENING.yes)}${choice("no", "Cache a negative answer for", NO, OPENING.no)}</div>
<div class="dn-bars" data-part="bars" aria-live="polite">${barsHtml(OPENING)}</div>
<div data-part="log">${logHtml(OPENING)}</div>
<p class="dn-legend"><span class="dn-key"><svg class="dn-sign" viewBox="0 0 10 16" aria-hidden="true"><path class="dn-out" d="M5 0V16"/></svg>query to the root</span><span class="dn-key"><svg class="dn-sign" viewBox="0 0 10 16" aria-hidden="true"><path class="dn-hit" d="M5 5V11"/></svg>no query to the root</span><span class="dn-key"><svg class="dn-sign dn-wide" viewBox="0 0 18 16" aria-hidden="true"><rect class="dn-kept" width="18" height="16" opacity="0.24"/></svg>cached</span></p>`;
}
