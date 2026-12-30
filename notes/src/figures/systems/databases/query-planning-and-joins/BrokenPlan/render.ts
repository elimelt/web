// Markup: the query with two conditions to switch, then the recorded plan
// with estimate beside actual count, then how many rows the scans read.

import { count, esc } from "#lib/format.ts";
import { MOST, OPENING, off, plan, type Line, type State } from "./model.ts";

/** Off by this much or more is drawn as the place where the plan goes wrong. */
const FAR = 10;

function stepName(l: Line): string {
  if (!l.table) return l.step;
  if (l.step === "Seq Scan") return `Scan all ${l.table}`;
  return `Look up ${l.table} in the index`;
}

/** `all` is what the loops of an index lookup found together: the rows of the join. */
function lineHtml(l: Line, all: number): string {
  const o = off(l);
  const far = o.times >= FAR;
  const again = l.loops > 1 ? `<b class="bp-loops">${count(l.loops)} times</b>` : "";
  const gap = far ? `<small>${count(Math.round(o.times))}× too ${o.low ? "low" : "high"}</small>` : "";
  const each = l.loops > 1 ? (l.actual ? "<small>per loop</small>" : `<small>per loop, rounded</small><small>${count(all)} in total</small>`) : "";
  return `<tr class="${far ? "bp-far" : ""}"><th scope="row"><span class="bp-step" data-depth="${l.depth}">${esc(stepName(l))} ${again}</span></th><td class="bp-guess">${count(l.guess)}${gap}</td><td>${count(l.actual)}${each}</td></tr>`;
}

export function planHtml(s: State): string {
  const p = plan(s);
  return `<table><thead><tr><th scope="col">Plan</th><th scope="col" class="bp-guess">estimated rows</th><th scope="col">actual rows</th></tr></thead><tbody>${p.lines.map((l) => lineHtml(l, p.lines[0].actual)).join("")}</tbody></table>
<div class="bp-read"><span><b>${count(p.read)}</b> rows read</span><span class="bp-bar" aria-hidden="true"><i style="width:${((p.read / MOST) * 100).toFixed(3)}%"></i></span></div>`;
}

const cond = (name: keyof State, column: string, value: string, on: boolean) =>
  `<label class="bp-line bp-cond"><input type="checkbox" name="${name}"${on ? " checked" : ""} disabled><code>and c.${column} = '${value}'</code></label>`;

export function render(): string {
  const s = OPENING;
  return `<div class="bp-query">
<code class="bp-line">select sum(o.total)</code>
<code class="bp-line">from customers c</code>
<code class="bp-line">join orders o on o.cust_id = c.id</code>
<code class="bp-line">where o.placed > '2026-12-21'</code>
<code class="bp-line">and c.country = 'NO'</code>
${cond("currency", "currency", "NOK", s.currency)}
${cond("language", "language", "nb", s.language)}
</div>
<div class="bp-plan" data-part="plan" aria-live="polite">${planHtml(s)}</div>
<div class="bp-with"><label><input type="checkbox" name="index" disabled><span>index on <code>orders.cust_id</code></span></label><label><input type="checkbox" name="stats" disabled><span>statistics on the three columns together</span></label></div>`;
}
