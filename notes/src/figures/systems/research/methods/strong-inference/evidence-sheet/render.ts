// Markup of the evidence sheet: the explanations, then a table with one row
// for each experiment, one column for each explanation, and what was found.

import { esc } from "#lib/format.ts";
import { EXPERIMENTS, RIVALS, start, struck, worth, type Sheet } from "./model.ts";

const WORDS = ["none", "one", "two", "three", "four", "five"];

function worthText(w: number[]): string {
  if (w.length === 1) return w[0] ? `would strike ${w[0]}` : "can’t strike any";
  const [a, b] = [w[0], w.at(-1)!];
  return a === b ? `strikes ${a} either way` : `strikes ${a} or ${b}`;
}

export function statusHtml(s: Sheet): string {
  const rivals = RIVALS.filter((r) => !s.missing.has(r.id));
  const out = struck(rivals, s.run);
  const left = rivals.filter((r) => !out.has(r.id)).map((r) => r.name);
  if (left.length === rivals.length) return `All ${WORDS[left.length]} are left.`;
  if (!left.length) return "None is left. Either the list lacks one, or a prediction was wrong.";
  const names = left.map((n) => `<b>${n}</b>`);
  if (left.length === 1) return `Only ${names[0]} is left.`;
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)} are left.`;
}

/** The explanations and the table. `live` is false in the page as built, before its script runs. */
export function sheetHtml(s: Sheet, live = true): string {
  const rivals = RIVALS.filter((r) => !s.missing.has(r.id));
  const out = struck(rivals, s.run);
  const left = rivals.filter((r) => !out.has(r.id));

  const claims = RIVALS.map((r) => {
    if (s.missing.has(r.id)) return `<li class="es-missing"><b>${r.name}</b> <button type="button" data-add="${r.id}">Put it back on the list</button></li>`;
    return `<li class="${out.has(r.id) ? "es-out" : ""}"><b>${r.name}</b> <span>${esc(r.claim)}</span></li>`;
  }).join("");

  const head = rivals.map((r) => `<div role="columnheader" class="${out.has(r.id) ? "es-out" : ""}">${r.name}</div>`).join("");
  const rows = EXPERIMENTS.map((e) => {
    const run = s.run.has(e.id);
    const cells = rivals
      .map((r) => {
        const wrong = run && r.predicts[e.id] !== e.found;
        const odd = ["44 ms", "0"].includes(r.predicts[e.id]) ? "" : "es-odd";
        const cls = `${odd} ${wrong ? "es-wrong" : out.has(r.id) ? "es-faded" : ""}`.trim();
        return `<div role="cell" class="${cls}">${wrong ? `<s>${r.predicts[e.id]}</s>` : r.predicts[e.id]}</div>`;
      })
      .join("");
    const note = !run && s.count && left.length ? `<small>${worthText(worth(left, e.id))}</small>` : "";
    const button = `<button type="button" data-run="${e.id}" aria-pressed="${run}" aria-label="${esc(e.name)}: ${run ? `found ${e.shown}. Take it back` : "run it"}"${live ? "" : " disabled"}>${run ? e.shown : "Run"}</button>`;
    return `<div role="row"><div role="rowheader">${esc(e.name)}${note}</div>${cells}<div role="cell">${button}</div></div>`;
  }).join("");

  return `<ul class="es-claims">${claims}</ul>
<div class="es-table" role="table" aria-label="What each explanation predicts for each experiment" style="--rivals:${rivals.length}"><div role="row" class="es-head"><div role="columnheader" class="es-corner">Experiment</div>${head}<div role="columnheader" class="es-label">Found</div></div>${rows}</div>`;
}

export const render = (): string => `<div data-part="sheet">${sheetHtml(start(), false)}</div>
<p class="es-status" data-part="status" aria-live="polite">${statusHtml(start())}</p>`;
