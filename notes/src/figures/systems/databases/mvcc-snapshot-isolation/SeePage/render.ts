import { fate, ids, lines, missing, names, sessions, verdict } from "./model.ts";

export interface View { who: string; picks: Set<number>; ran: boolean }

const pad = (v: string | number, n: number) => String(v).padStart(n);

export function whoHtml(who: string): string {
  return names
    .map((n) => {
      const s = sessions[n];
      return `<button type="button" role="radio" aria-checked="${n === who}" tabindex="${n === who ? 0 : -1}" data-who="${n}"><b>${n}</b>${s.me ? ` <small>is ${s.me}</small>` : ""}<br><span>${s.snapshot}</span></button>`;
    })
    .join("");
}

/** Every line of the page is a button until the query has run. */
export function pageHtml({ who, picks, ran }: View): string {
  return lines
    .map((l) => {
      const v = verdict(l, who);
      const picked = picks.has(l.lp);
      const wrong = ran && picks.size > 0 && picked !== v.seen;
      const cls = ["sp-line", ran ? (v.seen ? "sp-seen" : "sp-unseen") : picked ? "sp-picked" : "", wrong ? "sp-wrong" : ""].join(" ").trim();
      const why = ran ? `<span class="sp-why">${v.why}${wrong ? `<em>${picked ? "you picked it" : "you left it out"}</em>` : ""}</span>` : "";
      const label = `${l.name} ${l.balance}, xmin ${l.xmin}, xmax ${l.xmax || "none"}`;
      return `<button type="button" class="${cls}" data-lp="${l.lp}" aria-pressed="${ran ? v.seen : picked}" aria-label="${label}${ran ? `: ${v.seen ? "returned" : "not returned"}, ${v.why}` : ""}"${ran ? ' tabindex="-1"' : ""}><span class="sp-row"><i></i><code>${l.name.padEnd(8)} ${pad(l.balance, 4)}  ${l.xmin}  ${l.xmax || "  0"}</code>${why}</span></button>`;
    })
    .join("");
}

/** The ids as the session's snapshot sorts them, once the query has run. */
export function idsHtml({ who, ran }: View): string {
  if (!ran) return "";
  const s = sessions[who];
  const word = (x: number) => (s.me === x ? "own" : !missing(x, s) ? "done" : fate[x] === "aborted" ? "undone" : "not yet");
  const cells = ids.map((x) => `<li class="${missing(x, s) ? "sp-undone" : "sp-done"}">${x}<small>${word(x)}</small></li>`);
  return `<p>To ${who}, each transaction is</p><ol>${cells.join("")}</ol>`;
}

export function outHtml({ who, ran }: View): string {
  if (!ran) return "";
  const rows = sessions[who].returned.map((r) => ` ${r.name.padEnd(8)} | ${pad(r.balance, 7)}`);
  return ["   name   | balance", "----------+---------", ...rows, "(3 rows)"].join("\n");
}

export const runLabel = (who: string): string => `${who}=> select * from account;`;

export function render(view: View): string {
  return `
<div class="sp-who" role="radiogroup" aria-label="Whose snapshot" data-part="who">${whoHtml(view.who)}</div>
<div class="sp-head"><code>name  balance xmin xmax</code></div>
<div class="sp-page" data-part="page" role="group" aria-label="The versions in the file">${pageHtml(view)}</div>
<button type="button" class="sp-run" data-part="run"${view.ran ? " disabled" : ""}><code data-part="query">${runLabel(view.who)}</code> <kbd>Enter</kbd></button>
<pre class="sp-out" data-part="out" aria-live="polite">${outHtml(view)}</pre>
<div class="sp-ids" data-part="ids">${idsHtml(view)}</div>`;
}
