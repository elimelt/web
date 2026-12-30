// Markup for a day of views: the page on the server above, the browser's
// views under it, and the stretches in which the browser doesn't ask.

import { esc } from "#lib/format.ts";
import { CLOSE, day, OPEN, type Day } from "./model.ts";

export const PRESETS: [value: string, label: string][] = [
  ["max-age=3600", "max-age=3600"],
  ["no-cache", "no-cache"],
  ["no-store", "no-store"],
  ["", "no Cache-Control"],
];
export const OPENING = { field: "max-age=3600", change: 720 };

export const clock = (m: number): string => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
const pos = (m: number): string => (((m - OPEN) / (CLOSE - OPEN)) * 100).toFixed(2);

export function span(minutes: number): string {
  const n = (x: number, unit: string) => `${x} ${unit}${x === 1 ? "" : "s"}`;
  if (minutes < 1) return n(Math.round(minutes * 60), "second");
  if (minutes < 120) return n(Math.round(minutes), "minute");
  if (minutes < 60 * 48) return `${+(minutes / 60).toFixed(1)} hours`;
  return `${Math.round(minutes / 1440).toLocaleString("en-US")} days`;
}

const SAY = { sent: "requested, page sent", checked: "requested, 304", copy: "own copy, no request" } as const;

export function dayHtml(d: Day, change: number): string {
  const cut = pos(change);
  const views = d.views
    .map((v) => `<i class="hf-${v.how}${v.old ? " hf-stale" : ""}" style="left:${pos(v.at)}%" title="${clock(v.at)}, ${SAY[v.how]}${v.old ? ", out of date" : ""}"></i>`)
    .join("");
  const fresh = d.fresh.map(([a, b]) => `<i style="left:${pos(a)}%;width:${(Number(pos(b)) - Number(pos(a))).toFixed(2)}%"></i>`).join("");
  return `<div class="hf-server"><span style="width:${cut}%"><b>soup 6</b></span><span><b>soup 7</b></span></div>
<div class="hf-fresh">${fresh}</div>
<div class="hf-views">${views}</div>`;
}

export function keyHtml(d: Day): string {
  const n = (how: string, old = false) => d.views.filter((v) => v.how === how && v.old === old).length;
  const old = n("copy", true);
  return `<span><i class="hf-free"></i> copy still fresh</span><span><i class="hf-sent"></i> <b>${n("sent")}</b> requested, page sent</span><span><i class="hf-checked"></i> <b>${n("checked")}</b> requested, 304</span><span><i class="hf-copy"></i> <b>${n("copy")}</b> no request</span><span class="${old ? "hf-bad" : ""}"><i class="hf-copy hf-stale"></i> <b>${old}</b> no request, old price</span>`;
}

export function sayHtml(d: Day): string {
  const { stored, life, guessed } = d.policy;
  const rule = !stored
    ? "Nothing is kept, so every view fetches the whole page."
    : life === 0
      ? "The copy is kept, and checked before every use."
      : guessed
        ? `Last-Modified says that the page last changed 10 days ago. The browser uses a lifetime of a tenth of that, ${span(life)}.`
        : `The copy may be shown for ${span(life)} without a request.`;
  if (d.open) return `${rule} The old price was still showing at the last view of the day, <b>${span(d.worst)}</b> after the change.`;
  return d.worst ? `${rule} The old price was last shown <b>${span(d.worst)}</b> after the change.` : `${rule} No view showed an old price.`;
}

export function render(): string {
  const { field, change } = OPENING;
  const d = day(field, change);
  const presets = PRESETS.map(([v, label]) => `<button type="button" name="preset" value="${esc(v)}" aria-pressed="${v === field}" disabled>${label}</button>`).join("");
  const hours = [8, 10, 12, 14, 16, 18, 20].map((h) => `<span style="left:${pos(h * 60)}%">${h}:00</span>`).join("");
  return `<label class="hf-field"><span>Cache-Control:</span><input type="text" name="field" value="${esc(field)}" placeholder="(not sent)" maxlength="80" spellcheck="false" autocapitalize="off" autocomplete="off" disabled></label>
<div class="hf-presets" role="group" aria-label="Values to try">${presets}</div>
<p class="hf-tag">On the server</p>
<div class="hf-day"><div data-part="day">${dayHtml(d, change)}</div>
<input type="range" name="change" min="${OPEN + 10}" max="${CLOSE - 10}" step="10" value="${change}" aria-label="When the price changes" aria-valuetext="${clock(change)}" disabled>
<div class="hf-hours" aria-hidden="true">${hours}</div></div>
<p class="hf-key" data-part="key">${keyHtml(d)}</p>
<p class="hf-say" data-part="say" aria-live="polite">${sayHtml(d)}</p>`;
}
