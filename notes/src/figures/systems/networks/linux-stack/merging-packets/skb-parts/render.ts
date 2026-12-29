// Markup: the first packet's memory with the data pointer, and one small box
// for the payload of each packet that was merged behind it.

import { count } from "#lib/format.ts";
import { FRAGS, merged, MOST, type Stage } from "./model.ts";

export const START = 45;

const cells = (from: number, n: number) =>
  Array.from({ length: FRAGS }, (_, i) => (i < n ? `<i class="sp-on">${from + i}</i>` : "<i></i>")).join("");

export function partsHtml(packets: number, stage: Stage): string {
  const m = merged(packets, stage);
  const here = (at: Stage) => (at === stage ? ' class="sp-here"' : "");
  const next = m.frags.slice(1).map((n, k) => {
    const first = (k + 1) * (FRAGS + 1) + 1;
    return `<p class="sp-name">${k ? "and the next" : "<code>frag_list</code>: another sk_buff"}</p><div class="sp-cells"><i class="sp-on sp-own">${first}</i>${cells(first + 1, n)}</div>`;
  });
  return `<p class="sp-name"><code>head</code>: the first packet’s memory</p>
<div class="sp-memory"><span class="sp-free">free</span><span>Ethernet</span><span${here("ip")}>IP</span><span${here("tcp")}>TCP</span><span class="sp-payload${stage === "program" ? " sp-here" : ""}">packet 1</span></div>
<p class="sp-name"><code>frags</code>: where the other payloads are</p>
<div class="sp-cells"><i class="sp-none"></i>${cells(2, m.frags[0])}</div>
<div class="sp-list">${next.join("")}</div>`;
}

export function factsHtml(packets: number, stage: Stage): string {
  const m = merged(packets, stage);
  return `<span><code>data</code> at byte <b>${m.data}</b></span><span><code>len</code> <b>${count(m.len)}</b></span><span><code>truesize</code> <b>${count(m.truesize)}</b></span>`;
}

const radio = (value: Stage, label: string) => `<label><input type="radio" name="skb-stage" value="${value}"${value === "ip" ? " checked" : ""} disabled> ${label}</label>`;

export function render(): string {
  return `<div class="sp-set"><label class="sp-slide"><span data-part="packets">${START} packets</span><input type="range" name="n" min="1" max="${MOST}" value="${START}" aria-label="Packets merged" disabled></label><div class="sp-stage" role="radiogroup" aria-label="Who has the buffer"><span>read by</span>${radio("ip", "IP")}${radio("tcp", "TCP")}${radio("program", "recv")}</div></div>
<div class="sp-parts" data-part="parts">${partsHtml(START, "ip")}</div>
<p class="sp-facts" data-part="facts" aria-live="polite">${factsHtml(START, "ip")}</p>`;
}
