// Markup for the triple store: a query, its answers, and the facts, with the
// ones the answers rest on in blue.

import { esc } from "#lib/format.ts";
import { FACTS, QueryError, ask, type Fact } from "./model.ts";

export const START = "?who born_in/within* united_states\n?who lives_in/within* europe";
const SHOWN = 12;

export function answerHtml(facts: Fact[], query: string): { html: string; used: Set<number> } {
  try {
    const a = ask(facts, query);
    const used = new Set(a.rows.flatMap((r) => r.used));
    if (!a.rows.length) return { html: `<p>No answer. Nothing says whether that is because no fact fits or because a word is misspelled.</p>`, used };
    if (!a.names.length) return { html: `<p>Yes, the facts in blue say so.</p>`, used };
    const head = a.names.map((n) => `<th scope="col">${esc(n)}</th>`).join("");
    const rows = a.rows.slice(0, SHOWN).map((r) => `<tr>${r.values.map((v) => `<td>${esc(v)}</td>`).join("")}</tr>`).join("");
    const rest = a.rows.length - SHOWN;
    return { html: `<table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>${rest > 0 ? `<p>and ${a.capped ? "more than " : ""}${rest} more</p>` : ""}`, used };
  } catch (e) {
    if (e instanceof QueryError) return { html: `<p class="fa-error">${esc(e.message)}</p>`, used: new Set() };
    throw e;
  }
}

export function factsHtml(facts: Fact[], out: Set<number>, used: Set<string>, live: boolean): string {
  // Facts the reader added come first, where they can be seen.
  const order = [...facts.keys()].sort((a, b) => Number(b >= FACTS.length) - Number(a >= FACTS.length) || a - b);
  return order
    .map((i) => {
      const text = facts[i].join(" ");
      const lit = !out.has(i) && used.has(text);
      return `<li><button type="button" data-fact="${i}" aria-pressed="${!out.has(i)}" class="${lit ? "fa-used" : ""}"${live ? "" : " disabled"}>${esc(text)}${lit ? '<span class="fa-sr">, used</span>' : ""}</button></li>`;
    })
    .join("");
}

export function render(): string {
  const { html, used } = answerHtml(FACTS, START);
  const texts = new Set([...used].map((i) => FACTS[i].join(" ")));
  return `<div class="fa-top"><label class="fa-ask"><span>Query</span><textarea name="query" rows="3" spellcheck="false" autocapitalize="off" autocomplete="off" disabled>${esc(START)}</textarea></label>
<div class="fa-answer" data-part="answer" aria-live="polite">${html}</div></div>
<p class="fa-head">Facts, in blue where the answers rest on them. Press one to take it out or put it back.</p>
<ul data-part="facts">${factsHtml(FACTS, new Set(), texts, false)}</ul>
<form data-part="form"><label><span>Add a fact</span><input name="fact" spellcheck="false" autocapitalize="off" autocomplete="off" maxlength="120" value="martin manages priya" disabled></label><button type="submit" disabled>Add</button><span data-part="problem" role="status"></span></form>`;
}
