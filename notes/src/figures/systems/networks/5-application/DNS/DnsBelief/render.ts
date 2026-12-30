// Markup for the hostile reply: five records to keep or drop, and three
// lookups that come later.

import { LIAR, RECORDS, later } from "./model.ts";

const bare = (n: string) => n.replace(/\.$/, "");

export function laterHtml(keep: boolean[]): string {
  return later(keep)
    .map((l) => {
      const wrong = l.address === LIAR;
      const how = l.queries === 0 ? "from the cache" : wrong ? "from the attacker, taken for com’s server" : l.queries === 1 ? "after asking again" : `after ${l.queries} queries`;
      return `<li class="db-user ${wrong ? "db-wrong" : "db-right"}"><span class="db-mark" aria-hidden="true">${wrong ? "✕" : "✓"}</span><span><b>${bare(l.name)}</b> <span class="db-where">${l.address}${wrong ? ", the attacker’s address" : ""}</span><small class="db-how">${how}</small></span></li>`;
    })
    .join("");
}

export function verdictHtml(keep: boolean[]): string {
  const ls = later(keep);
  const wrong = ls.filter((l) => l.address === LIAR).length;
  if (wrong) return `${wrong === 1 ? "One of these lookups returns" : "Two of these lookups return"} the attacker’s address.`;
  return keep[0] ? "All three addresses are correct, and nothing has to be asked twice." : "All three addresses are correct, but www.example.org has to be asked for again.";
}

export function render(): string {
  const keep = RECORDS.map(() => true);
  const rows = RECORDS.map(
    ([name, , type, data], i) =>
      `<label class="db-record"><input type="checkbox" class="db-keep" name="keep" value="${i}" checked disabled><span class="db-text"><b>${bare(name)}</b> <span class="db-data">${type === "NS" ? "is run by" : "is at"} ${bare(data)}</span></span></label>`,
  ).join("");
  return `<div class="db-columns"><fieldset class="db-reply"><legend class="db-head">Reply from 198.51.100.77. Records to keep:</legend>${rows}</fieldset>
<div><p class="db-head">Three later lookups</p><ul class="db-later" data-part="later">${laterHtml(keep)}</ul></div></div>
<p class="db-verdict" data-part="verdict" aria-live="polite">${verdictHtml(keep)}</p>
<p class="db-note">The cache held nothing under com before. Each lookup starts from the records kept here.</p>`;
}
