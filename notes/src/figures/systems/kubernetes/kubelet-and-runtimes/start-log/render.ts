// Markup of the start log: recorded lines, and between them the long gaps,
// each a bar on one scale. Without scripts every gap already has its answer.

import { esc } from "#lib/format.ts";
import { GAPS, LINES, asked, length, total, type Kind } from "./model.ts";

const WIDEST = Math.max(...asked().map(length));

export const answerHtml = (i: number, said?: Kind): string => {
  const g = GAPS[i];
  return `<b>${g.kind === "work" ? "Work." : "Waiting."}</b> ${said && said !== g.kind ? `<span class="sl-said">Not ${said}.</span> ` : ""}${esc(g.why)}`;
};

export const askHtml = (i: number): string =>
  `<span class="sl-ask" role="group" aria-label="${Math.round(length(i))} ms after ${esc(LINES[i].text)}: work or waiting?"><button type="button" data-say="work">work</button><button type="button" data-say="waiting">waiting</button></span>`;

export const sumHtml = (): string => `Waiting: <b>${Math.round(total("waiting"))} ms</b>. Work: <b>${Math.round(total("work"))} ms</b>.`;

export function render(): string {
  const rows = LINES.map((l, i) => {
    const line = `<li class="sl-line"><span class="sl-at">${(l.at / 1000).toFixed(3)}</span><span class="sl-who">${l.who}</span><code>${esc(l.text)}</code></li>`;
    if (!GAPS[i]) return line;
    const width = ((length(i) / WIDEST) * 100).toFixed(1);
    return `${line}<li class="sl-gap" data-gap="${i}" data-kind="${GAPS[i].kind}"><div class="sl-bar"><i style="width:${width}%"></i><span class="sl-ms">${Math.round(length(i))} ms</span></div><div class="sl-answer" data-part="answer" aria-live="polite">${answerHtml(i)}</div></li>`;
  }).join("");
  return `<ol class="sl-log">${rows}</ol>
<div class="sl-foot"><span data-part="sum" tabindex="-1" aria-live="polite">${sumHtml()}</span><button type="button" data-part="all" hidden>Show all four</button></div>`;
}
