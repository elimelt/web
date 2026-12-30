// Markup of the date figure: the source letters, the letters written below
// them, and lines as thick as the attention between the two. Everything is
// placed in per cent, so one drawing fits every width. The opening state is
// recorded from the model (opening.json, checked by the test).

import { esc } from "#lib/format.ts";
import type { View } from "./model.ts";
import opening from "./opening.json" with { type: "json" };

export const OPENING = "8. Dezember 2026";
export const MAX = 40;

/** The answer always has room for ten letters, in the middle 80% of the width. */
const TARGET = { left: 10, width: 80, letters: 10 };

const center = (i: number, n: number, left: number, width: number) => left + ((i + 0.5) * width) / n;

function lines(view: View, at: number): string {
  const n = view.src.length;
  const cols = Math.max(TARGET.letters, view.out.length);
  const draw = (t: number, on: boolean) =>
    view.weights[t]
      .map((w, j) => {
        if (w < (on ? 0.03 : 0.12)) return "";
        const x = center(j, n, 0, 100).toFixed(2);
        const y = center(t, cols, TARGET.left, TARGET.width).toFixed(2);
        return `<path${on ? ' class="dr-on"' : ""} d="M${x} 0C${x} 55 ${y} 45 ${y} 100" stroke-width="${((on ? 15 : 6) * w).toFixed(1)}"/>`;
      })
      .join("");
  return view.weights.map((_, t) => (t === at ? "" : draw(t, false))).join("") + (view.weights[at] ? draw(at, true) : "");
}

const name = (c: string) => (c === " " ? "space" : c);

export function sourceHtml(view: View, at: number, focus: number, live: boolean): string {
  const row = view.weights[at] ?? [];
  // One per cent sign says what the numbers are; long dates have no room for it.
  const unit = view.src.length > 20 ? -1 : row.indexOf(Math.max(...row));
  return view.src
    .map((c, j) => {
      const covered = view.covered.includes(j);
      const share = Math.round(100 * (row[j] ?? 0));
      return `<button type="button" class="dr-src" value="${j}" aria-pressed="${covered}" aria-label="${esc(name(c))}${covered ? ", covered" : ""}" tabindex="${j === focus ? 0 : -1}"${live ? "" : " disabled"}><i>${share >= 5 ? `${share}${j === unit ? "<u>%</u>" : ""}` : ""}</i>${c === " " ? '<b class="dr-space"></b>' : `<b>${esc(c)}</b>`}</button>`;
    })
    .join("");
}

export function outputHtml(view: View, at: number, live: boolean): string {
  const n = Math.max(TARGET.letters, view.out.length);
  return Array.from({ length: n }, (_, t) => {
    const c = view.out[t];
    const was = view.open[t] ?? "";
    if (c === undefined) return `<span class="dr-gap"><i>${esc(was)}</i></span>`;
    const changed = c !== was;
    return `<button type="button" class="dr-out${changed ? " dr-changed" : ""}" value="${t}" aria-pressed="${t === at}" aria-label="${esc(c)}${changed ? `, was ${esc(was || "nothing")}` : ""}" tabindex="${t === at ? 0 : -1}"${live ? "" : " disabled"}><b>${esc(c)}</b><i>${changed ? esc(was) : ""}</i></button>`;
  }).join("");
}

export const linesHtml = (view: View, at: number): string =>
  `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines(view, at)}</svg>`;

/** The covered letters as they stand in the source: "8 and Dezember". */
function runs(view: View): string {
  const out: string[] = [];
  view.covered.forEach((j, k) => {
    if (k && view.covered[k - 1] === j - 1) out[out.length - 1] += view.src[j];
    else out.push(view.src[j]);
  });
  const words = out.map((s) => (s.trim() ? `<b>${esc(s.trim())}</b>` : "a space"));
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

export function readout(view: View, at: number): string {
  if (!view.src.length) return "Type a date.";
  if (!view.out.length) return "Every letter is covered, so there is nothing to look at.";
  const top = view.weights[at]
    .map((w, j) => ({ w, j }))
    .filter(({ w }) => w >= 0.05)
    .sort((a, b) => b.w - a.w)
    .slice(0, 3)
    .map(({ w, j }) => `${view.src[j] === " " ? "a space" : `<b>${esc(view.src[j])}</b>`} (${Math.round(100 * w)}%)`);
  const looks = `The <b>${esc(view.out[at])}</b> looks at ${top.join(", ")}.`;
  if (!view.covered.length) return looks;
  const [now, was] = [view.out.join(""), view.open.join("")];
  return `${looks} ${now === was ? `The answer stands without ${runs(view)}.` : `Without ${runs(view)} it writes <b>${esc(now)}</b>, not ${esc(was)}.`}`;
}

export function render(): string {
  const view = opening as View;
  return `<div class="dr-stage" style="--n:${view.src.length}" data-part="stage">
<div class="dr-row dr-source" data-part="source" role="group" aria-label="Letters read. Press one to cover it.">${sourceHtml(view, 0, 0, false)}</div>
<div class="dr-lines" data-part="lines">${linesHtml(view, 0)}</div>
<div class="dr-row dr-target" data-part="target" role="group" aria-label="Letters written. Press one to see where it looks.">${outputHtml(view, 0, false)}</div>
</div>
<p class="dr-readout" data-part="readout" aria-live="polite">${readout(view, 0)}</p>
<div class="dr-foot"><span>Tap a letter of the answer to see where it looked. Tap letters of the date, or drag across them, to cover them.</span><label>Another date <input name="text" value="${esc(OPENING)}" maxlength="${MAX}" size="28" spellcheck="false" autocomplete="off" disabled></label></div>`;
}
