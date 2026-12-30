// Markup for the slab machine: the CPU's two arrays, the shared store, the pages, and a
// strip with the cost of the latest calls.

import { count } from "#lib/format.ts";
import { Caller, MOST, NAMES } from "./run.ts";

export const OPENING = "+1200 -900oldest";
export const SHOWN = 300; // calls in the strip
const W = 600;
const H = 130;
const LOW = 10;
const HIGH = 100_000;
const y = (c: number): number => H - (Math.log10(Math.max(c, LOW) / LOW) / Math.log10(HIGH / LOW)) * H;

export function strip(c: Caller): string {
  const shown = c.calls.slice(-SHOWN);
  const paths = new Map<string, string>();
  shown.forEach((call, i) => {
    const key = call.step.path;
    paths.set(key, `${paths.get(key) ?? ""}M${i * 2 + 1} ${H}V${y(call.cost).toFixed(1)}`);
  });
  const lines = [100, 1000, 10_000]
    .map((v) => `<line class="sm-line" x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${W}" y="${y(v) - 4}" text-anchor="end">${count(v)}</text>`)
    .join("");
  const turn = shown.findIndex((q, i) => i > 0 && q.kind !== shown[i - 1].kind);
  const mark = turn > 0 ? `<line class="sm-turn" x1="${turn * 2}" x2="${turn * 2}" y1="0" y2="${H}"/>` : "";
  return `${[...paths].map(([k, d]) => `<path class="sm-${k}" d="${d}"/>`).join("")}${lines}${mark}`;
}

const bar = (size: number, label: string): string =>
  `<span class="sm-bar" title="${label}: ${Math.max(size, 0)} of ${NAMES.sheaf}"><i style="width:${(Math.max(size, 0) / NAMES.sheaf) * 100}%"></i></span>`;

export function arrays(c: Caller): string {
  const { main, spare, full } = c.cache;
  const store = Array.from({ length: 10 }, (_, i) => bar(i < full.length ? NAMES.sheaf : 0, "stored array")).join("");
  return `<div class="sm-cpu"><p>This CPU</p>${bar(main.length, "main array")}${bar(spare?.length ?? 0, "spare array")}</div>
<div class="sm-store"><p>Store, for all CPUs</p><div>${store}</div></div>`;
}

export function pages(c: Caller): string {
  const n = NAMES.objects;
  return c
    .pages()
    .map(({ held, waiting }) => `<i><b style="height:${((held / n) * 100).toFixed(1)}%"></b><s style="height:${((waiting / n) * 100).toFixed(1)}%"></s></i>`)
    .join("");
}

export function facts(c: Caller): Record<string, string> {
  const waiting = c.cache.waiting();
  const total = c.cache.slabs.size * NAMES.objects;
  return {
    held: count(c.held.length),
    waiting: count(waiting),
    empty: count(total - waiting - c.held.length),
    pages: count(c.cache.slabs.size),
  };
}

export function render(): string {
  const c = new Caller();
  c.script(OPENING);
  const f = facts(c);
  const buttons = (sign: string, word: string) =>
    [1, 60, 600].map((n) => `<button type="button" data-go="${sign}${n}" disabled aria-label="${word} ${n}">${n}</button>`).join("");
  return `<div class="sm-keys">
<span class="sm-set">Allocate ${buttons("+", "Allocate")}</span>
<span class="sm-set">Free ${buttons("-", "Free")}</span>
<label class="sm-set">taking the <select name="order" disabled><option value="oldest">oldest</option><option value="newest">newest</option><option value="random">random</option></select></label>
<button type="button" class="sm-clear" name="clear" disabled>Start empty</button>
</div>
<p class="sm-say" data-part="say" aria-live="polite"><span class="sm-n"><b data-n="held">${f.held}</b> <span class="sm-k sm-held">held by the caller</span></span> <span class="sm-n"><b data-n="waiting">${f.waiting}</b> <span class="sm-k sm-waiting">free, in an array</span></span> <span class="sm-n"><b data-n="empty">${f.empty}</b> <span class="sm-k sm-none">free, on their page</span></span></p>
<div class="sm-body">
<div class="sm-arrays" data-part="arrays">${arrays(c)}</div>
<div class="sm-field"><p><b data-n="pages">${f.pages}</b> pages, ${NAMES.objects} objects each</p><div class="sm-pages" data-part="pages">${pages(c)}</div></div>
</div>
<svg class="sm-strip" viewBox="0 -8 ${W} ${H + 8}" data-part="strip" role="img" aria-label="Instructions spent in each of the last ${SHOWN} calls, on a logarithmic scale">${strip(c)}</svg>
<p class="sm-foot">Instructions in each of the last ${SHOWN} calls. <span class="sm-k sm-array">array only</span> <span class="sm-k sm-store">also the store</span> <span class="sm-k sm-slabs">also the pages</span></p>`;
}
export { Caller, MOST };
