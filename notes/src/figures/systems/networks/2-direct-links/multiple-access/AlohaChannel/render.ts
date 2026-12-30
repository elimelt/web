// Markup of the channel: a bar up for every slot that delivered a frame, a bar
// down for every collision, nothing for silence; below it, on the same slots,
// how many stations wait and how many the current setting is right for.

import { type Channel, FIXED, LIVE_FROM, ODDS, type Rule, SLOTS, WAKE, play } from "./model.ts";

/** Seed of the crowd on the page: a typical one, see the averages in slotted.json. */
export const SEED = 144;
const TOP = 70;
/** The height that carries a label, in stations. */
const MARK = 50;

export const RULES: [Rule, string][] = [
  ["fixed", "fixed chance"],
  ["you", "manual"],
  ["estimate", "shared count"],
  ["backoff", "backoff"],
];

const bars = (c: Channel, sound: 1 | 2): string =>
  c.sounds.map((s, i) => (s === sound ? (sound === 1 ? `M${i} 40V4h1V40z` : `M${i} 42V78h1V42z`) : "")).join("");

export function stripSvg(c: Channel): string {
  return `<svg viewBox="0 0 ${SLOTS} 82" preserveAspectRatio="none" aria-hidden="true"><path class="ac-ok" d="${bars(c, 1)}"/><path class="ac-hit" d="${bars(c, 2)}"/><path class="ac-axis" d="M0 41H${SLOTS}"/></svg>`;
}

/** What the lower chart's two marks stand for under each rule. */
export const crowdKey = (covered: boolean): string => (covered ? "stations waiting, shown at the end" : "stations waiting");
export const aimKey = (rule: Rule, odds: number): string =>
  rule === "estimate" ? "the count that all stations share" : rule === "you" ? "how many waiting stations your setting suits" : `how many waiting stations this setting suits: ${odds}`;

const y = (n: number): string => (TOP - Math.min(TOP, n)).toFixed(1);

/** aims: the crowd size each slot's setting suits, or none for backoff. */
export function crowdSvg(c: Channel, aims: number[], covered: boolean): string {
  const area = c.waiting.map((n, i) => `L${i} ${y(n)}H${i + 1}`).join("");
  const aim = aims.map((n, i) => `${i ? "L" : "M"}${i} ${y(n)}H${i + 1}`).join("");
  return `<svg viewBox="0 0 ${SLOTS} ${TOP}" preserveAspectRatio="none" aria-hidden="true">${covered || !area ? "" : `<path class="ac-crowd" d="M0 ${TOP}${area}V${TOP}z"/>`}<path class="ac-mark" d="M0 ${TOP - MARK}H${SLOTS}"/>${aim ? `<path class="ac-aim" d="${aim}"/>` : ""}<path class="ac-axis" d="M0 ${TOP}H${SLOTS}"/></svg>`;
}

export const counts = (c: Channel): { ok: number; hit: number; silent: number } => ({
  ok: c.sounds.filter((s) => s === 1).length,
  hit: c.sounds.filter((s) => s === 2).length,
  silent: c.sounds.filter((s) => s === 0).length,
});

export function score(c: Channel, covered: boolean): string {
  const n = counts(c);
  const heard = `<span><i class="ac-ok"></i>${n.ok} delivered</span> <span><i class="ac-hit"></i>${n.hit} collisions</span> <span>${n.silent} silent</span>`;
  return `${heard} <b>${covered ? `slot ${c.sounds.length} of ${SLOTS}` : `${c.stations.length} still waiting`}</b>`;
}

export const oddsText = (odds: number): string => `1 in ${odds}`;

export const SAY: Record<Rule, string> = {
  fixed: "The setting holds for all 240 slots.",
  you: `Slots 1 to ${LIVE_FROM} are over. The slider sets the chance for the rest. More collisions than silence mean that it is too high.`,
  estimate: "Every station listens to every slot and keeps the same count.",
  backoff: "Each station knows only how often its own frame has collided, so there is no common setting to draw.",
  told: "",
};

export function render(): string {
  const c = play("fixed", SEED);
  const at = ODDS.indexOf(FIXED);
  return `<div class="ac-top"><div class="ac-rules" role="group" aria-label="Who sets the chance">${RULES.map(([r, name]) => `<button type="button" name="rule" value="${r}" aria-pressed="${r === "fixed"}" disabled>${name}</button>`).join(" ")}</div><span class="ac-play"><button type="button" name="run">Pause</button> <button type="button" name="ten" hidden>Ten slots</button></span></div>
<div class="ac-set"><label><span>Each waiting station sends</span> <output name="odds">${oddsText(FIXED)}</output><input type="range" name="aim" min="0" max="${ODDS.length - 1}" value="${at}" aria-valuetext="${oddsText(FIXED)}" disabled></label></div>
<p class="ac-say" data-part="say" aria-live="polite">${SAY.fixed}</p>
<p class="ac-score" data-part="score">${score(c, false)}</p>
<div class="ac-strip" data-part="strip" role="img" aria-label="240 slots: bars up are delivered frames, bars down are collisions">${stripSvg(c)}</div>
<div class="ac-below"><div class="ac-crowdbox" data-part="crowd">${crowdSvg(c, c.sounds.map(() => FIXED), false)}</div><span class="ac-scale" style="bottom:${((MARK / TOP) * 100).toFixed(1)}%">${MARK} waiting</span><span class="ac-wake" style="left:${(WAKE.slot / SLOTS) * 100}%">${WAKE.stations} stations wake</span></div>
<p class="ac-key"><span><i class="ac-crowd"></i><span data-part="crowdkey">${crowdKey(false)}</span></span> <span data-part="aimrow"><i class="ac-aim"></i><span data-part="aimkey">${aimKey("fixed", FIXED)}</span></span></p>`;
}
