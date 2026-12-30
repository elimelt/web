// Markup: one lane per cache with its reads as ticks and its leases as bars,
// and the write as a band from the moment it arrives to the moment it is done.

import { CACHES, meanWait, SPAN, run, share, type Run } from "./model.ts";

export interface View {
  term: number;
  write: number;
  cut: boolean[];
}
export const START: View = { term: 10, write: 30, cut: [false, true, false] };

const at = (t: number): string => `${((Math.max(0, Math.min(t, SPAN)) / SPAN) * 100).toFixed(2)}%`;
const wide = (from: number, to: number): string => `${((Math.max(0, Math.min(to, SPAN) - Math.max(0, from)) / SPAN) * 100).toFixed(2)}%`;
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
  const n = v.cut.filter(Boolean).length;
  const mean = meanWait(v.term, n);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const row = (name: string, asks: string, waits: string) => `<tr><th scope="row">${name}</th><td>${asks}</td><td>${waits}</td></tr>`;
  return `<table><thead><tr><td></td><th scope="col">Reads that ask the server</th><th scope="col">The write waits</th></tr></thead><tbody>${row(
    "In this minute",
    `<b>${pct(r.asked / r.total)}</b> (${r.asked} of ${r.total})`,
    `<b>${wait < 0.05 ? "0 s" : secs(wait)}</b>`,
  )}${row("On average", `<b>${pct(share(v.term))}</b> while no write waits`, n && v.term ? `<b>${secs(mean)}</b>, ${v.term} s at most` : "<b>0 s</b>")}</tbody></table>`;
}

/** A mark every 10 seconds, at the same places as the reads above it. */
const AXIS = [0, 10, 20, 30, 40, 50, 60].map((t) => `<span style="left:${at(t)}">${t % 20 ? "" : t === SPAN ? `${t} s` : t}</span>`).join("");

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
<div class="lt-row lt-axis" aria-hidden="true"><span class="lt-name"></span><div>${AXIS}</div></div>
<div class="lt-sliders"><label>Lease term <output data-part="termsay">${v.term} s</output><input type="range" name="term" min="0" max="60" value="${v.term}" disabled></label><label>The write arrives at <output data-part="writesay">${v.write} s</output><input type="range" name="write" min="0" max="60" value="${v.write}" disabled></label></div>
<div class="lt-result" data-part="result" aria-live="polite">${resultHtml(v, r)}</div>
<p class="lt-key"><span><i class="lt-k-ask"></i>a read that asks the server</span> <span><i class="lt-k-hit"></i>a read from the cache</span> <span><i class="lt-k-lease"></i>a lease</span> <span><i class="lt-k-wait"></i>the write waits</span> <span><i class="lt-k-lost"></i>no answer</span> <span><b class="lt-old">orange</b> is the old price, <b class="lt-new">blue</b> the new one</span></p>`;
}
