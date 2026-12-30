// One row for each run. Above its line the names that have an account, below it those that have none.

import { ALL, CHANCE, HALF, RUNS, runs, SPAN, tells, TRIES, VERSIONS, type Run, type Version } from "./model.ts";

const W = 480;
const L = 84;
const R = 392;
const TOP = 26;
const ROW = 38;
const TICK = 14;
const BASE = TOP + RUNS * ROW;
export const H = BASE + 38;

const r1 = (n: number) => Math.round(n * 10) / 10;
export const x = (us: number) => r1(L + ((us - SPAN[0]) / (SPAN[1] - SPAN[0])) * (R - L));

function lane(values: number[], y: number, up: boolean, kind: string): string {
  const inside = values.filter((v) => v >= SPAN[0] && v <= SPAN[1]);
  const left = values.filter((v) => v < SPAN[0]).length;
  const right = values.filter((v) => v > SPAN[1]).length;
  const [a, b] = up ? [y - TICK, y - 1] : [y + 1, y + TICK];
  const base = up ? y - 3 : y + 13;
  return (
    inside.map((v) => `<line class="${kind}" x1="${x(v)}" x2="${x(v)}" y1="${a}" y2="${b}"/>`).join("") +
    (left ? `<text class="${kind}" x="${L - 4}" y="${base}" text-anchor="end">‹ ${left}</text>` : "") +
    (right ? `<text class="${kind}" x="${R + 4}" y="${base}">${right} ›</text>` : "")
  );
}

function row(run: Run, i: number): string {
  const y = TOP + i * ROW + ROW / 2;
  return `<line class="ra-axis" x1="${L}" x2="${R}" y1="${y}" y2="${y}"/><text x="0" y="${y + 5}">run ${i + 1}</text>
${lane(run.has, y, true, "ra-has")}${lane(run.none, y, false, "ra-not")}
<text class="${tells(run.pairs) ? "ra-tells" : "ra-count"}" x="${W}" y="${y + 5}" text-anchor="end">${run.pairs}</text>`;
}

export function drawing(version: Version, step: number): string {
  const scale = [-50, -25, 0, 25, 50, 75]
    .map((us) => `<line class="ra-grid" x1="${x(us)}" x2="${x(us)}" y1="${TOP}" y2="${BASE}"/><text x="${x(us)}" y="${BASE + 16}" text-anchor="middle">${us > 0 ? "+" : us < 0 ? "−" : ""}${Math.abs(us)}</text>`)
    .join("");
  return `<text class="ra-has" x="${L}" y="14">▎above: has an account</text><text class="ra-not" x="${R}" y="14" text-anchor="end">▎below: has none</text><text x="${W}" y="14" text-anchor="end">pairs</text>
${scale}<text x="${(L + R) / 2}" y="${H - 5}" text-anchor="middle">µs from the median of the names without an account</text>
${runs(version, step).map(row).join("\n")}`;
}

export const tries = (step: number): string => (step === 0 ? "1 try" : `${TRIES[step]} tries`);

export function say(version: Version, step: number): string {
  const n = runs(version, step).filter((r) => tells(r.pairs)).length;
  return `The response times of the two groups differ by more than chance <b>in ${n === RUNS ? `all ${n}` : `${n || "none"} of the ${RUNS}`} runs</b>.`;
}

const plain = (s: string) => s.replace(/<[^>]+>/g, "");
export const label = (version: Version, step: number): string =>
  `Median response times of failed logins for 40 names in ${RUNS} runs, ${tries(step)} for each name. ${plain(say(version, step))} Pairs, run by run: ${runs(version, step).map((r) => r.pairs).join(", ")} of ${ALL}.`;

export const NAMES: Record<Version, string> = {
  first: "First: hash for accounts only",
  second: "Second: hash for every name",
  third: "Third: records every failure",
};

export function render(version: Version = "second", step = TRIES.length - 1): string {
  const radios = VERSIONS.map((v) => `<label><input type="radio" name="version" value="${v}"${v === version ? " checked" : ""} disabled>${NAMES[v]}</label>`).join("");
  return `<fieldset class="ra-pick"><legend>Version</legend>${radios}</fieldset>
<label class="ra-tries"><span>Median over <output data-part="count">${tries(step)}</output> per name</span><input type="range" name="tries" min="0" max="${TRIES.length - 1}" step="1" value="${step}" aria-valuetext="${tries(step)}" disabled></label>
<svg viewBox="0 0 ${W} ${H}" data-part="drawing" role="img" aria-label="${label(version, step)}">${drawing(version, step)}</svg>
<p class="ra-say" data-part="say" aria-live="polite">${say(version, step)}</p>
<p class="ra-caption">Each mark is the median response time of one name. Numbers at the edges count names outside the drawn range.</p>
<p class="ra-caption"><b>pairs</b>: of the ${ALL} pairs of a name with an account and a name without, the number in which the name with the account took longer. Without a time difference it would be about ${ALL / 2}, and between ${CHANCE[0]} and ${CHANCE[1]} in 19 runs of 20. Counts outside that range are bold.</p>
<p class="ra-caption">Recorded on one machine with a toy server and a toy client.</p>`;
}
