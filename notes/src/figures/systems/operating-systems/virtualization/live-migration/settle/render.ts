// Drawing of the two rates against what is left to send, and the band of
// amounts small enough for the limit.

import { count } from "#lib/format.ts";
import { FIRST, PAGES, PER_MIB, RANGE, outcome, type Setting } from "./model.ts";

const W = 480;
const H = 272;
const X0 = 46;
const X1 = 466;
const Y0 = 206;
const Y1 = 26;
const TOP = 20000;
const x = (left: number): number => X0 + ((X1 - X0) * left) / PAGES;
const y = (rate: number): number => Y0 - ((Y0 - Y1) * rate) / TOP;
const n = (v: number): string => v.toFixed(1);
const s1 = (v: number): string => v.toFixed(1);

export function drawing(s: Setting): string {
  const o = outcome(s);
  const met = o.after !== null;
  const band = Math.max(3, x(o.allowed) - X0);
  const stop = met ? x(o.allowed) : x(o.settles);
  const ticks = [0, 64, 128, 192, 256]
    .map((m) => `<line class="st-grid" x1="${n(x(m * PER_MIB))}" x2="${n(x(m * PER_MIB))}" y1="${Y0}" y2="${Y0 + 5}"/><text x="${n(x(m * PER_MIB))}" y="${Y0 + 19}" text-anchor="middle">${m}</text>`)
    .join("");
  const rates = [0, 10000, 20000].map((r) => `<line class="st-grid" x1="${X0}" x2="${X1}" y1="${n(y(r))}" y2="${n(y(r))}"/><text x="${X0 - 6}" y="${n(y(r) + 4)}" text-anchor="end">${r ? `${r / 1000}k` : 0}</text>`).join("");
  // The orange name goes above its line, or below where the blue line is in the way.
  const nameX = X0 + Math.min(band, 60) + 8;
  const slope = (at: number): number => y(s.writes * (1 - (at - X0) / (X1 - X0)));
  const under = y(o.send) - slope(nameX) + 7;
  const nameY = under > -14 && under < 4 ? slope(nameX + 108) + 17 : slope(nameX) - 7;
  const cross =
    o.settles > 0
      ? `<line class="st-drop" x1="${n(x(o.settles))}" x2="${n(x(o.settles))}" y1="${n(y(o.send))}" y2="${met ? Y0 : Y0 + 34}"/><circle class="st-dot" cx="${n(x(o.settles))}" cy="${n(y(o.send))}" r="4.5"/>`
      : "";
  // Under the axis: what is left comes from the right and ends here.
  const lane = Y0 + 34;
  const arrow = X1 - stop < 14 ? "" : `<path class="st-go" d="M${X1} ${lane}H${n(stop + 8)}"/><path class="st-tip" d="M${n(stop + 1)} ${lane}l9 -4.5v9z"/>`;
  return `${rates}<rect class="st-band" x="${X0}" y="${Y1}" width="${n(band)}" height="${Y0 - Y1}"><title>Little enough for the limit</title></rect>${ticks}
<text x="0" y="12">pages a second</text><text x="${X1}" y="${Y0 + 54}" text-anchor="end">MiB still to send, from 256 down</text>
<line class="st-send" x1="${X0}" x2="${X1}" y1="${n(y(o.send))}" y2="${n(y(o.send))}"/><text class="st-send-name" x="${X1}" y="${n(y(o.send) - 7)}" text-anchor="end">sent</text>
<line class="st-stale" x1="${X0}" x2="${X1}" y1="${n(y(s.writes))}" y2="${Y0}"/><text class="st-stale-name" x="${n(nameX)}" y="${n(nameY)}">written again</text>
${cross}${arrow}`;
}

const mib = (pages: number): string => String(Math.round(pages / PER_MIB));

export function verdict(s: Setting): string {
  const o = outcome(s);
  if (o.after !== null) {
    const floor = o.shortest > 0.05 ? ` It could never have been shorter than ${s1(o.shortest)} s.` : "";
    return `<b>Finishes.</b> ${o.after < 0.05 ? "From the first moment" : `After ${o.after < 10 ? s1(o.after) : Math.round(o.after)} s of copying,`} what is left fits in a stop of ${s1(s.limit)} s.${floor}`;
  }
  return `<b>Never finishes.</b> It settles with ${mib(o.settles)} MiB to send, a stop of ${s1(o.shortest)} s, and the limit is ${s1(s.limit)} s.`;
}

export function label(s: Setting): string {
  const o = outcome(s);
  return `Pages a second against MiB still to send. A flat line at ${count(o.send)} for pages sent, and a line for pages written again that falls from ${count(s.writes)} at nothing left to zero at 256 MiB left. ${verdict(s).replace(/<[^>]+>/g, "")}`;
}

export const show = {
  writes: (v: number): string => `${count(v)} a second`,
  link: (v: number): string => `${v} MiB/s`,
  limit: (v: number): string => `${s1(v)} s`,
};

export function render(): string {
  const names = { writes: "Writes", link: "Link", limit: "Longest stop allowed" } as const;
  const sliders = (Object.keys(names) as (keyof typeof names)[])
    .map((k) => {
      const r = RANGE[k];
      return `<label class="st-${k}"><span>${names[k]} <output data-part="${k}-value">${show[k](FIRST[k])}</output></span><input type="range" name="${k}" min="${r.min}" max="${r.max}" step="${r.step}" value="${FIRST[k]}" aria-valuetext="${show[k](FIRST[k])}" disabled></label>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" data-part="drawing" role="img" aria-label="${label(FIRST)}">${drawing(FIRST)}</svg>
<div class="st-side"><div class="st-sliders">${sliders}</div><p class="st-key"><i></i>little enough for the longest stop allowed</p><p class="st-verdict" data-part="verdict" aria-live="polite">${verdict(FIRST)}</p></div>`;
}
