// Markup of the start log: recorded lines, and between them the long gaps,
// each a bar on one scale with what fills it.

import { esc } from "#lib/format.ts";
import { GAPS, LINES, asked, length, total, type Kind } from "./model.ts";

const WIDEST = Math.max(...asked().map(length));

const answerHtml = (i: number): string => `<b>${GAPS[i].kind === "work" ? "Work." : "Waiting."}</b> ${esc(GAPS[i].why)}`;

const sumHtml = (): string => `Waiting: <b>${Math.round(total("waiting"))} ms</b>. Work: <b>${Math.round(total("work"))} ms</b>.`;

export function render(): string {
  const rows = LINES.map((l, i) => {
    const line = `<li class="sl-line"><span class="sl-at">${(l.at / 1000).toFixed(3)}</span><span class="sl-who">${l.who}</span><code>${esc(l.text)}</code></li>`;
    if (!GAPS[i]) return line;
    const width = ((length(i) / WIDEST) * 100).toFixed(1);
    return `${line}<li class="sl-gap" data-kind="${GAPS[i].kind}"><div class="sl-bar"><i style="width:${width}%"></i><span class="sl-ms">${Math.round(length(i))} ms</span></div><div class="sl-answer">${answerHtml(i)}</div></li>`;
  }).join("");
  return `<ol class="sl-log">${rows}</ol>
<p class="sl-foot">${sumHtml()}</p>`;
}
