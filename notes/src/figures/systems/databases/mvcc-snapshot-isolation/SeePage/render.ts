import { fate, ids, lines, missing, names, sessions, verdict } from "./model.ts";

const pad = (v: string | number, n: number) => String(v).padStart(n);

export function whoHtml(who: string): string {
  return names
    .map((n) => {
      const s = sessions[n];
      return `<button type="button" role="radio" aria-checked="${n === who}" tabindex="${n === who ? 0 : -1}" data-who="${n}"><b>${n}</b>${s.me ? ` <small>is ${s.me}</small>` : ""}<br><span>${s.snapshot}</span></button>`;
    })
    .join("");
}

/** The versions in the file, those that the session's query returns marked, each with the reason. */
export function pageHtml(who: string): string {
  return lines
    .map((l) => {
      const v = verdict(l, who);
      const label = `${l.name} ${l.balance}, xmin ${l.xmin}, xmax ${l.xmax || "none"}: ${v.seen ? "returned" : "not returned"}, ${v.why}`;
      return `<li class="sp-line ${v.seen ? "sp-seen" : "sp-unseen"}" aria-label="${label}"><span class="sp-row"><i></i><code>${l.name.padEnd(8)} ${pad(l.balance, 4)}  ${l.xmin}  ${l.xmax || "  0"}</code><span class="sp-why">${v.why}</span></span></li>`;
    })
    .join("");
}

/** The ids as the session's snapshot sorts them. */
export function idsHtml(who: string): string {
  const s = sessions[who];
  const word = (x: number) => (s.me === x ? "own" : !missing(x, s) ? "done" : fate[x] === "aborted" ? "aborted" : "not yet");
  const cells = ids.map((x) => `<li class="${missing(x, s) ? "sp-undone" : "sp-done"}">${x}<small>${word(x)}</small></li>`);
  return `<p>Which transactions are done for ${who}</p><ol>${cells.join("")}</ol>`;
}

export function outHtml(who: string): string {
  const rows = sessions[who].returned.map((r) => ` ${r.name.padEnd(8)} | ${pad(r.balance, 7)}`);
  return ["   name   | balance", "----------+---------", ...rows, "(3 rows)"].join("\n");
}

export const queryText = (who: string): string => `${who}=> select * from account;`;

export function render(who: string): string {
  return `
<div class="sp-who" role="radiogroup" aria-label="Whose snapshot" data-part="who">${whoHtml(who)}</div>
<div class="sp-head"><code>name  balance xmin xmax</code></div>
<ul class="sp-page" data-part="page" aria-label="The versions in the file">${pageHtml(who)}</ul>
<p class="sp-query"><code data-part="query">${queryText(who)}</code></p>
<pre class="sp-out" data-part="out" aria-live="polite">${outHtml(who)}</pre>
<div class="sp-ids" data-part="ids">${idsHtml(who)}</div>`;
}
