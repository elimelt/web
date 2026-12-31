// Markup for the handover: two sliders for when S2 and S3 hear of view 2, and
// under them, on the same scale, when each server can answer.

import { SPAN, START, both, handover, stale, type Heir, type Setting } from "./model.ts";

const s = (n: number) => `${n} second${n === 1 ? "" : "s"}`;
/** Where a second lies on the scale. Sliders' thumbs are 16 px wide, so their centres run from 8 px in to 8 px in. */
const at = (t: number) => `calc(8px + (100% - 16px) * ${t / SPAN})`;
const span = (a: number, b: number) => `left:${at(a)};width:calc((100% - 16px) * ${(b - a) / SPAN})`;

export function verdict(heir: Heir, x: Setting): string {
  const h = handover(heir, x);
  const d = both(h);
  const old = stale(h);
  const reads = x.alone && old > 0 ? ` <b class="ho-bad">S1 answers reads for ${s(old)} after ${heir} has started,</b> without the new writes.` : "";
  if (d > 0) return `<b class="ho-bad">For ${s(d)} both S1 and S3 accept writes,</b> and neither has the other’s.${reads}`;
  if (d < 0) return `<b>For ${s(-d)} no server accepts writes.</b>${reads}`;
  if (heir === "S2") return reads ? `<b class="ho-bad">S1 answers reads for ${s(old)} after S2 has started,</b> without the new writes.` : "<b>S1 stops as S2 starts.</b>";
  return `<b>${reads ? "S1 accepts no more writes when S3 starts" : "S1 stops as S3 starts"},</b> because S2 and S3 hear of view 2 at the same time.${reads}`;
}

export function rowsHtml(heir: Heir, x: Setting): string {
  const h = handover(heir, x);
  const d = both(h);
  const bad = d > 0 ? `<div class="ho-band"><i class="ho-both" style="${span(h.newFrom, h.oldUntil)}"></i></div>` : "";
  const reads = x.alone && h.readsUntil > h.oldUntil ? `<i class="ho-reads" style="${span(h.oldUntil, h.readsUntil)}"><span>reads only</span></i>` : "";
  const old = h.oldUntil > 0 ? `<i class="ho-old" style="${span(0, h.oldUntil)}"></i>` : "";
  const fresh = h.newFrom < SPAN ? `<i class="ho-new" style="${span(h.newFrom, SPAN)}"></i>` : "";
  return `<div class="ho-pair">${bad}<div class="ho-row"><b>S1</b><div class="ho-track">${old}${reads}</div></div><div class="ho-row"><b>${heir}</b><div class="ho-track">${fresh}</div></div></div>`;
}

const slider = (name: "s2" | "s3", x: Setting) =>
  `<label class="ho-row ho-slide"><b>${name.toUpperCase()}</b><input type="range" name="${name}" min="0" max="${SPAN}" step="1" value="${x[name]}" aria-label="Second in which ${name.toUpperCase()} hears of view 2" disabled></label>`;

export const said = (x: Setting) => `S2 hears of view 2 after ${s(x.s2)}, S3 after ${s(x.s3)}.`;

export function render(x = START): string {
  const ticks = [0, 5, 10].map((t) => `<span style="left:${at(t)}">${t ? `${t} s` : "0"}</span>`).join("");
  const part = (heir: Heir, title: string) =>
    `<h4>${title}</h4><div data-heir="${heir}"><div data-part="rows-${heir}">${rowsHtml(heir, x)}</div><p class="ho-said" data-part="said-${heir}" aria-live="polite">${verdict(heir, x)}</p></div>`;
  return `<h4>When each server hears of view 2</h4>${slider("s2", x)}${slider("s3", x)}<div class="ho-row"><b></b><div class="ho-ticks" aria-hidden="true">${ticks}</div></div>
${part("S2", "View 2 names S2, the backup of view 1")}
${part("S3", "View 2 names S3, which has a full copy")}
<p class="ho-foot"><span><i class="ho-old"></i> S1 finishes reads and writes</span><span><i class="ho-new"></i> the new primary finishes them</span><label><input type="checkbox" name="alone" disabled> S1 answers reads without asking S2</label></p>`;
}
