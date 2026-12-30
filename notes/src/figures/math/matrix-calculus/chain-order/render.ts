// Markup of the chain (boxes drawn to the matrices' shapes, a button at each
// joint) and of the orders listed so far.
import { count } from "#lib/format.ts";
import { letters, orders, type Block, type Chain, type Run } from "./model.ts";

const pct = (x: number): string => `${+(x * 100).toFixed(3)}%`;

export function chainHtml(chain: Chain, row: Block[], live: boolean): string {
  // One scale for the whole life of a chain, so a product is drawn as small as it is.
  const wide = chain.sizes.slice(1).reduce((s, n) => s + n, 0);
  const tall = Math.max(...chain.sizes.slice(0, -1));
  const parts = row.map((b, i) => {
    const box = `<span class="co-block"><span class="co-name">${letters(b.name)}</span><span class="co-box" style="--w:${(b.cols / wide).toFixed(5)}"><i style="padding-top:${pct(b.rows / b.cols)}"></i></span><span class="co-size">${b.rows}×${b.cols}</span></span>`;
    if (i === row.length - 1) return box;
    const c = row[i + 1];
    return `${box}<button type="button" class="co-joint" data-joint="${i}" aria-label="Multiply ${letters(b.name)}, ${b.rows} by ${b.cols}, with ${letters(c.name)}, ${c.rows} by ${c.cols}"${live ? "" : " disabled"}>×</button>`;
  });
  return `<span class="co-strut" style="--h:${(tall / wide).toFixed(5)}"></span>${parts.join("")}`;
}

export function runsHtml(chain: Chain, runs: Run[], latest?: string): string {
  const all = orders(chain.sizes);
  const max = all.at(-1)!.total;
  return [...runs]
    .sort((a, b) => b.total - a.total)
    .map((r) => {
      const n = r.steps.length;
      const from = r.order.startsWith("(".repeat(n - 1)) ? ` <span>from the ${chain.first}</span>` : r.order.endsWith(")".repeat(n - 1)) ? ` <span>from the ${chain.last}</span>` : "";
      const best = r.total === all[0].total ? ` <span class="co-best">fewest</span>` : "";
      return `<li class="co-run${r.order === latest ? " co-latest" : ""}"><span class="co-line"><span class="co-order"><b>${r.order}</b>${from}${best}</span><span class="co-total">${count(r.total)}</span></span><span class="co-bar" style="width:${pct(r.total / max)}"></span><span class="co-steps">${r.steps.map(count).join(" + ")}</span></li>`;
    })
    .join("");
}

/** What the current joins have cost, or how many of the orders are listed. */
export function noteHtml(chain: Chain, spent: number[], found: number): string {
  if (spent.length) return `${spent.map(count).join(" + ")} multiplications so far.`;
  const all = orders(chain.sizes).length;
  return found === all ? `All ${all} orders shown.` : `${found} of ${all} orders shown.`;
}

export function render(chain: Chain, start: Block[]): string {
  const all = orders(chain.sizes);
  const tried = all.filter((r) => chain.tried.includes(r.order));
  return `<div class="co-chain" data-part="chain">${chainHtml(chain, start, false)}</div>
<div class="co-note"><span data-part="note" aria-live="polite">${noteHtml(chain, [], tried.length)}</span> <button type="button" class="co-again" data-part="again" hidden>Start over</button></div>
<ol class="co-runs" data-part="runs">${runsHtml(chain, tried)}</ol>
<noscript><ol class="co-runs">${runsHtml(chain, all.filter((r) => !tried.includes(r)))}</ol></noscript>`;
}
