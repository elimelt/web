// Markup for the two caches, the keys to ask for, and the chart below them.

import { DISTANCE } from "./distance.ts";
import { KEYS, LAST, ROOM, START, apart, chances, opening, type Pair, type Setup } from "./model.ts";

const W = 10;
const bars = (values: number[]): string =>
  values
    .slice(0, LAST + 1)
    .map((v, t) => (v > 0.0005 ? `M${t * W + 1} 100V${(100 - 100 * v).toFixed(2)}H${t * W + W - 1}V100Z` : ""))
    .join("");

const slots = (cache: number[], other: number[]): string =>
  cache.map((k, i) => `<span class="tc-key${k === other[i] ? " tc-same" : ""}">${KEYS[k]}</span>`).join("");
const signs = (pair: Pair): string => pair.first.map((k, i) => `<span>${k === pair.second[i] ? "=" : ""}</span>`).join("");

/** What happened so far, in words. */
export function story(pair: Pair, room: number): string {
  const n = pair.requests.length;
  if (!n) return "No requests yet.";
  const different = new Set(pair.requests).size;
  const shown = pair.requests.slice(-20).map((k) => KEYS[k]).join(" ");
  const so = `${n} request${n > 1 ? "s" : ""}: ${n > 20 ? "… " : ""}${shown}. `;
  if (pair.met) return `${so}<b>Equal since request ${pair.met}.</b>`;
  return `${so}${different} different key${different > 1 ? "s" : ""} so far, room for ${room}.`;
}

export interface View {
  first: string;
  signs: string;
  second: string;
  story: string;
  apart: string;
  distance: string;
  /** Left edge of the marker, in percent of the chart, or off it. */
  now: string;
  read: string;
  chances: string[];
}

const percent = (v: number): string => (v > 0 && v < 0.01 ? "under 1%" : v < 1 && v > 0.99 ? "over 99%" : `${Math.round(v * 100)}%`);

export function view(setup: Setup, pair: Pair): View {
  const still = apart(setup);
  const distance = DISTANCE[setup.skewed ? "skewed" : "alike"][setup.room - 1];
  const t = pair.requests.length;
  return {
    first: slots(pair.first, pair.second),
    signs: signs(pair),
    second: slots(pair.second, pair.first),
    story: story(pair, setup.room),
    apart: bars(still),
    distance: bars(distance),
    now: t <= LAST ? `${(((t + 0.5) / (LAST + 1)) * 100).toFixed(2)}%` : "-10%",
    read: t <= LAST ? `After ${t} random request${t === 1 ? "" : "s"}, ${percent(still[t])} of such pairs still differ, and the distribution of cache 1 is at distance ${(distance[t] ?? 0).toFixed(2)} from stationary.` : `After ${t} requests: beyond the chart.`,
    chances: chances(setup.skewed).map((p) => `${(p * 100).toFixed(p < 0.1 ? 1 : 0)}%`),
  };
}

export function render(): string {
  const v = view(START, opening());
  const keys = KEYS.map((k, i) => `<button type="button" data-key="${i}" aria-label="Request key ${k}" disabled>${k}<small data-part="chance${i}">${v.chances[i]}</small></button>`).join("");
  return `<div class="tc-set"><label>Room for <output data-part="roomSay">${START.room}</output> keys <input type="range" name="room" min="${ROOM.min}" max="${ROOM.max}" step="1" value="${START.room}" aria-label="How many keys fit in a cache" disabled></label>
<label><input type="checkbox" name="skewed" disabled> some keys are more popular</label></div>
<div class="tc-ask"><p class="tc-note">Request a key, or draw one at random</p><div class="tc-keys">${keys}</div>
<div class="tc-do"><button type="button" name="one" disabled>Random request</button><button type="button" name="all" disabled>Run until equal</button><button type="button" name="again" disabled>Start again</button></div></div>
<div class="tc-caches"><span class="tc-name">Cache 1</span><div class="tc-row" data-part="first">${v.first}</div>
<span class="tc-name"></span><div class="tc-row tc-signs" data-part="signs" aria-hidden="true">${v.signs}</div>
<span class="tc-name">Cache 2</span><div class="tc-row" data-part="second">${v.second}</div></div>
<p class="tc-story" aria-live="polite" data-part="story">${v.story}</p>
<p class="tc-legend"><span class="tc-apart">probability that the two caches still differ after this many random requests</span> <span class="tc-distance">distance of cache 1 from the stationary distribution</span></p>
<div class="tc-plot"><svg viewBox="0 0 ${(LAST + 1) * W} 100" preserveAspectRatio="none" aria-hidden="true"><path class="tc-apart" data-part="apart" d="${v.apart}"/><path class="tc-distance" data-part="distance" d="${v.distance}"/></svg><i data-part="now" style="left:${v.now}"></i><span class="tc-top">1</span></div>
<div class="tc-axis" aria-hidden="true">${[0, 10, 20, 30, 40].map((t) => `<span style="left:${(((t + 0.5) / (LAST + 1)) * 100).toFixed(2)}%">${t}</span>`).join("")}</div>
<p class="tc-read" data-part="read">${v.read}</p>`;
}
