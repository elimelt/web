// Markup: one lane per cache with its reads as ticks and its leases as bars,
// and the write as a band from the moment it arrives to the moment it is done.

import { CACHES, SPAN, run, type Run } from "./model.ts";

export interface View {
  term: number;
  write: number;
  cut: boolean[];
}
export const START: View = { term: 10, write: 30, cut: [false, true, false] };

const at = (t: number): string => `${((Math.min(t, SPAN) / SPAN) * 100).toFixed(2)}%`;
const wide = (from: number, to: number): string => `${((Math.max(0, Math.min(to, SPAN) - from) / SPAN) * 100).toFixed(2)}%`;
const secs = (t: number): string => `${t.toFixed(1)} s`;
const age = (old: boolean): string => (old ? "lt-old" : "lt-new");

export function laneHtml(v: View, r: Run, i: number): string {
  const { reads, leases } = r.lanes[i];
  const bars = leases.filter((l) => l.to > l.from).map((l) => `<i class="lt-lease ${age(l.old)}" style="left:${at(l.from)};width:${wide(l.from, l.to)}"></i>`).join("");
  const ticks = reads.map((x) => `<i class="lt-${x.kind} ${age(x.old)}" style="left:${at(x.t)}"></i>`).join("");
  const wait = `<i class="lt-wait" style="left:${at(v.write)};width:${wide(v.write, r.done)}"></i>`;
  return wait + bars + ticks;
}

export function markHtml(v: View, r: Run): string {
  const wait = r.done - v.write;
  const say = wait < 0.05 ? "new price, stored at once" : `new price, waits ${secs(wait)}`;
  // The words run towards the side that has room.
  return v.write >= SPAN / 2 ? `<span style="right:${(100 - (v.write / SPAN) * 100).toFixed(2)}%">${say} ▾</span>` : `<span style="left:${at(v.write)}">▾ ${say}</span>`;
}

export function resultHtml(v: View, r: Run): string {
  const wait = r.done - v.write;
  return `<b>${r.asked}</b> of ${r.total} answered reads went to the server (${Math.round((r.asked / r.total) * 100)}%). The write waited <b>${wait < 0.05 ? "0 s" : secs(wait)}</b>.`;
}

export const laneLabel = (v: View, r: Run, i: number): string => {
  const l = r.lanes[i];
  const n = (k: string) => l.reads.filter((x) => x.kind === k).length;
  return `Cache ${i + 1}: ${n("ask")} reads went to the server, ${n("hit")} were answered from the cache${n("lost") ? `, ${n("lost")} got no answer` : ""}.`;
};

export function render(v: View = START): string {
  const r = run(v.term, v.write, v.cut);
  const lanes = Array.from(
    { length: CACHES },
    (_, i) => `<div class="lt-row"><label class="lt-name"><span>Cache ${i + 1}</span><span class="lt-cut"><input type="checkbox" name="cut" value="${i}" ${v.cut[i] ? "checked" : ""} disabled aria-label="Cut cache ${i + 1} off when the write arrives"> cut off</span></label><div class="lt-lane" role="img" data-lane="${i}" aria-label="${laneLabel(v, r, i)}">${laneHtml(v, r, i)}</div></div>`,
  ).join("");
  return `<div class="lt-row lt-top"><span class="lt-name"></span><div class="lt-mark" data-part="mark">${markHtml(v, r)}</div></div>
${lanes}
<div class="lt-row lt-axis" aria-hidden="true"><span class="lt-name"></span><div><span>0</span><span>20</span><span>40</span><span>60 s</span></div></div>
<div class="lt-sliders"><label>Lease term <output data-part="termsay">${v.term} s</output><input type="range" name="term" min="0" max="60" value="${v.term}" disabled></label><label>The write arrives at <output data-part="writesay">${v.write} s</output><input type="range" name="write" min="0" max="60" value="${v.write}" disabled></label></div>
<p class="lt-result" data-part="result" aria-live="polite">${resultHtml(v, r)}</p>
<p class="lt-key"><i class="lt-k-ask"></i> a read that asks the server <i class="lt-k-hit"></i> a read from the cache <i class="lt-k-lease"></i> a lease <i class="lt-k-lost"></i> no answer <span class="lt-k-price"><b class="lt-old">orange</b> is the old price, <b class="lt-new">blue</b> the new one</span></p>`;
}
