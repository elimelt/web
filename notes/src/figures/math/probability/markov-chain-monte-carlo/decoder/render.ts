// Markup: the cipher text with the current reading under each word, the key, and the score over the tries.
// Letters that are read right are dark, the others pale. Blue is the Metropolis walk, orange hill climbing.

import { LAST, EVERY, PASSAGE, advance, begin, letters, type Run, type Try } from "./model.ts";

export const START = { seed: 12, tries: 1200 };
/** How many keys one press of the button tries. */
export const BATCH = 20;
/** Log chance per symbol at the bottom and the top of the chart. */
const LOW = -5.6;
const HIGH = -2;

const height = (v: number): string => (((HIGH - Math.min(HIGH, Math.max(LOW, v))) / (HIGH - LOW)) * 100).toFixed(1);
export const path = (run: Run): string => run.curve.map((v, i) => `${i ? "L" : "M"}${(i * EVERY * 1000) / LAST} ${height(v)}`).join("");
export const goal = (run: Run): string => height(run.goal / (run.cipher.length + 1));

const caps = (s: number): string => letters([s]).toUpperCase();

export function words(run: Run): string {
  const { cipher, right, walk } = run;
  let html = "";
  let from = 0;
  for (let i = 0; i <= cipher.length; i++) {
    if (i < cipher.length && cipher[i] !== 0) continue;
    const word = [...cipher.subarray(from, i)];
    from = i + 1;
    html += `<span class="cw-word"><i>${word.map(caps).join("")}</i><b>${word.map((s) => `<u data-s="${s}"${walk.key[s] === right[s] ? ' class="cw-ok"' : ""}>${letters([walk.key[s]])}</u>`).join("")}</b></span> `;
  }
  return html;
}

export function key(run: Run): string {
  const used = new Set(run.cipher);
  return Array.from({ length: 26 }, (_, i) => i + 1)
    .map((s) => `<span data-k="${s}"${used.has(s) ? "" : ' class="cw-unused"'}><i>${caps(s)}</i><b class="${run.walk.key[s] === run.right[s] ? "cw-ok" : ""}">${letters([run.walk.key[s]])}</b></span>`)
    .join("");
}

export function times(change: number): string {
  const size = Math.abs(change) / Math.LN10;
  if (size < 4) {
    const n = 10 ** size;
    return n < 10 ? n.toFixed(1) : Math.round(n).toLocaleString("en-US");
  }
  const whole = Math.floor(size);
  const lead = (10 ** (size - whole)).toFixed(1);
  return lead === "10.0" ? `10<sup>${whole + 1}</sup>` : `${lead} × 10<sup>${whole}</sup>`;
}

export function tried(t: Try | null, climb: boolean, used: Set<number>): string {
  if (!t) return "A random key.";
  if (t.a === t.b) return `${caps(t.a)} was picked twice, so nothing changes.`;
  const swap = `Swap ${caps(t.a)} and ${caps(t.b)}: `;
  if (!used.has(t.a) && !used.has(t.b)) return `${swap}neither occurs in the text, so nothing changes.`;
  if (t.change === 0) return `${swap}the text stays as likely. ${t.taken ? "Accepted." : "Rejected."}`;
  const by = times(t.change);
  if (t.change > 0) return `${swap}${by} times likelier. Accepted.`;
  if (climb) return `${swap}${by} times less likely. Rejected.`;
  return `${swap}${by} times less likely, so the probability of acceptance is 1 in ${by}. ${t.taken ? "Accepted." : "Rejected."}`;
}

export const count = (run: Run): string => run.walk.tries.toLocaleString("en-US");
export const taken = (run: Run): string => `${run.better.toLocaleString("en-US")} better and ${run.worse.toLocaleString("en-US")} worse keys accepted`;

const part = (runs: boolean[], name: string): string => (runs.length ? `${name} ${runs.filter(Boolean).length} of ${runs.length}` : "");
export function tally(walks: boolean[], climbs: boolean[]): string {
  const parts = [part(walks, "Metropolis"), part(climbs, "hill climbing")].filter(Boolean);
  return parts.length ? `Finished runs that read the text: ${parts.join(", ")}.` : "No finished runs yet.";
}

export function render(): string {
  const run = begin(PASSAGE, START.seed, false);
  advance(run, START.tries);
  return `<p class="cw-legend">Strong letters are read right, pale ones wrong. The program doesn't have this information.</p>
<div class="cw-text" data-part="text" aria-hidden="true">${words(run)}</div>
<p class="cw-spoken" data-part="spoken" aria-live="polite">Reading after ${count(run)} steps: ${letters(run.cipher.map((s) => run.walk.key[s]))}</p>
<div class="cw-key" data-part="key" role="img" aria-label="The current key: what each letter of the cipher is taken to mean">${key(run)}</div>
<p class="cw-last" data-part="last">${tried(run.last, false, new Set(run.cipher))}</p>
<div class="cw-buttons"><button type="button" name="run" disabled>Run</button><button type="button" name="one" disabled>One step</button><button type="button" name="fresh" disabled>New random key</button> <button type="button" name="many" disabled>Run ${BATCH} random keys</button>
<label><input type="checkbox" name="climb" disabled> Accept only better keys (hill climbing)</label></div>
<div class="cw-chart" role="img" aria-label="Score of the current key over the steps. It rises in steps toward the score of the right key.">
<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><g data-part="old"></g><line class="cw-goal" data-part="goal" x2="1000" y1="${goal(run)}" y2="${goal(run)}"/><path class="cw-walk" data-part="curve" d="${path(run)}"/></svg>
<span class="cw-goal-name" data-part="goal-name" style="top:${goal(run)}%">score of the right key</span>
</div>
<div class="cw-axis"><span>0</span><span><b data-part="count">${count(run)}</b> steps, <span data-part="taken">${taken(run)}</span></span><span>${LAST.toLocaleString("en-US")}</span></div>
<p class="cw-tally" data-part="tally" aria-live="polite">${tally([], [])}</p>
<details class="cw-own"><summary>Use another text</summary><label>English text to encipher, from one word to 1,500 characters<textarea name="own" rows="3" maxlength="1500" spellcheck="false" disabled></textarea></label></details>`;
}
