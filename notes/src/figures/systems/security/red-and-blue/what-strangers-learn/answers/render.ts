// Above, all 40 names on a scale from nothing to 2.4 ms. Below, a slice of that scale, drawn 24 times as wide.

import { count } from "#lib/format.ts";
import { dots, HALF, slower, stack, TRIES, VERSIONS, type Dot, type Version } from "./model.ts";

const W = 480;
const L = 6;
const R = W - 6;
export const FULL = [0, 2400] as const;
export const NEAR = [1250, 1350] as const;
const AXIS = 34;
const NEAR_TOP = 92;
const ROW = 94;
const BASE = NEAR_TOP + 2 * ROW;
export const H = BASE + 22;
const GAP = 7.2;
const RADIUS = 3.2;

const r1 = (n: number) => Math.round(n * 10) / 10;
const at = ([a, b]: readonly [number, number]) => (us: number) => r1(L + ((us - a) / (b - a)) * (R - L));
const full = at(FULL);
const near = at(NEAR);

function ticks(all: Dot[]): string {
  return all
    .filter((d) => d.us <= FULL[1])
    .map((d) => `<line class="${d.account ? "ra-has" : "ra-not"}" x1="${full(d.us)}" x2="${full(d.us)}" y1="${d.account ? AXIS - 12 : AXIS + 2}" y2="${d.account ? AXIS - 2 : AXIS + 12}"/>`)
    .join("");
}

function row(all: Dot[], account: boolean): string {
  const y = NEAR_TOP + (account ? 1 : 2) * ROW - 10;
  const own = all.filter((d) => d.account === account);
  const inside = own.filter((d) => d.us >= NEAR[0] && d.us <= NEAR[1]).map((d) => near(d.us));
  const levels = stack(inside, GAP);
  const marks = inside.map((x, i) => `<circle class="${account ? "ra-has" : "ra-not"}" cx="${x}" cy="${r1(y - levels[i] * GAP)}" r="${RADIUS}"/>`).join("");
  const faster = own.filter((d) => d.us < NEAR[0]).length;
  const later = own.filter((d) => d.us > NEAR[1]).length;
  const top = y - ROW + 26;
  return `<text class="ra-name" x="${L}" y="${top}">${account ? "has an account" : "has none"}</text>${marks}
${faster ? `<text x="${L}" y="${top + 17}">${faster} further left</text>` : ""}${later ? `<text x="${R}" y="${top}" text-anchor="end">${later} further right</text>` : ""}`;
}

export function drawing(version: Version, step: number): string {
  const all = dots(version, step);
  const [a, b] = [full(NEAR[0]), full(NEAR[1])];
  const scale = [0, 500, 1000, 1500, 2000]
    .map((us) => `<text x="${full(us)}" y="${AXIS + 26}" text-anchor="${us ? "middle" : "start"}">${us / 1000}${us === 2000 ? " ms" : ""}</text>`)
    .join("");
  const fine = [1250, 1270, 1290, 1310, 1330, 1350]
    .map((us) => `<line class="ra-grid" x1="${near(us)}" x2="${near(us)}" y1="${NEAR_TOP}" y2="${BASE}"/><text x="${near(us)}" y="${BASE + 16}" text-anchor="${us === 1250 ? "start" : us === 1350 ? "end" : "middle"}">${(us / 1000).toFixed(2)}${us === 1350 ? " ms" : ""}</text>`)
    .join("");
  const beyond = all.filter((d) => d.us > FULL[1]).length;
  return `<path class="ra-lens" d="M${a} ${AXIS - 14}H${b}V${AXIS + 14}L${R} ${NEAR_TOP}H${L}L${a} ${AXIS + 14}Z"/>
<line class="ra-axis" x1="${L}" x2="${R}" y1="${AXIS}" y2="${AXIS}"/>${ticks(all)}${scale}
${beyond ? `<text x="${R}" y="${AXIS - 18}" text-anchor="end">${beyond} further right</text>` : ""}
<rect class="ra-near" x="${L}" y="${NEAR_TOP}" width="${R - L}" height="${2 * ROW}"/>${fine}
<line class="ra-axis" x1="${L}" x2="${R}" y1="${NEAR_TOP + ROW}" y2="${NEAR_TOP + ROW}"/><line class="ra-axis" x1="${L}" x2="${R}" y1="${BASE}" y2="${BASE}"/>
${row(all, true)}
${row(all, false)}`;
}

const PAIRS = HALF * HALF;

export const tries = (step: number): string => (step === 0 ? "1 try" : `${count(TRIES[step])} tries`);

export function say(version: Version, step: number): string {
  const n = slower(dots(version, step));
  const how = n === PAIRS ? `<b>in all ${PAIRS}</b>` : `<b>in ${n} of ${PAIRS}</b>`;
  return `Pair every name that has an account with every name that has none: ${how} pairs, the one with the account took longer. If the time said nothing, it would be about ${PAIRS / 2}.`;
}

const plain = (s: string) => s.replace(/<[^>]+>/g, "");
export const label = (version: Version, step: number): string => `Times of refusals for 40 names, ${tries(step)} each. ${plain(say(version, step))}`;

export const NAMES: Record<Version, string> = {
  first: "first: hashes known names",
  second: "second: hashes every name",
  third: "third: also notes every failure",
};

export function render(version: Version = "second", step = 0): string {
  const radios = VERSIONS.map((v) => `<label><input type="radio" name="version" value="${v}"${v === version ? " checked" : ""} disabled>${NAMES[v]}</label>`).join("");
  return `<fieldset class="ra-pick"><legend>Version</legend>${radios}</fieldset>
<label class="ra-tries"><span>For each name, the middle time of <output data-part="count">${tries(step)}</output></span><input type="range" name="tries" min="0" max="${TRIES.length - 1}" step="1" value="${step}" aria-valuetext="${tries(step)}" disabled></label>
<svg viewBox="0 0 ${W} ${H}" data-part="drawing" role="img" aria-label="${label(version, step)}">${drawing(version, step)}</svg>
<p class="ra-say" data-part="say" aria-live="polite">${say(version, step)}</p>
<p class="ra-caption">Recorded on one machine, from a toy server and a toy client. Below, a slice of the upper scale, 24 times as wide.</p>`;
}
