// Markup for the two orders: a strip of eight tablets each, a tick for every
// page of the chosen domain.

import { count, esc } from "#lib/format.ts";
import { TABLETS } from "../webtable/table.ts";
import { DOMAINS, look, tabletsOf, type Outcome, type Place } from "./model.ts";

export const DEFAULT = "mit.edu";

function strip(places: readonly Place[]): string {
  const hit = tabletsOf(places);
  const boxes = Array.from({ length: TABLETS }, (_, i) => `<i class="${hit.has(i) ? "bo-hit" : ""}" style="left:${(i * 100) / TABLETS}%"></i>`).join("");
  const ticks = places.map((p) => `<b style="left:${(p.x * 100).toFixed(2)}%"></b>`).join("");
  return `<span class="bo-strip" aria-hidden="true">${boxes}${ticks}</span>`;
}

const inTablets = (p: readonly Place[]): string => (p.length ? `in ${tabletsOf(p).size} of ${TABLETS} tablets` : "in no tablet");

export function stripsHtml(o: Outcome): string {
  const back = o.domain.split(".").reverse().join(".");
  const row = (what: string, name: string, p: readonly Place[]) =>
    `<div class="bo-row"><p><span>${what}</span> <code>${esc(name)}</code><strong>${inTablets(p)}</strong></p>${strip(p)}</div>`;
  return row("As written", `…${o.domain}/…`, o.written) + row("Host reversed", `${back}…`, o.turned);
}

export const answer = (o: Outcome): string => (!o.domain ? "Type a domain." : o.pages.length ? `${count(o.pages.length)} page${o.pages.length > 1 ? "s" : ""}` : "no page in the table");

export function render(): string {
  const o = look(DEFAULT);
  return `<p class="bo-ask"><label for="bo-domain">Pages at</label> <input id="bo-domain" name="domain" value="${DEFAULT}" list="bo-domains" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80" disabled> <output data-part="answer" for="bo-domain">${answer(o)}</output></p>
<datalist id="bo-domains">${DOMAINS.map((d) => `<option value="${d}"></option>`).join("")}</datalist>
<div data-part="strips">${stripsHtml(o)}</div>`;
}
