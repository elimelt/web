// Markup: one block per sk_buff. The first has the first packet's memory with
// the data pointer, and one small box for each payload that was merged behind.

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
    return `<div class="sp-skb"><p class="sp-name">sk_buff of packet ${first}, linked behind the first</p><div class="sp-cells"><i class="sp-on sp-own">${first}</i>${cells(first + 1, n)}</div></div>`;
  });
  return `<div class="sp-skb"><p class="sp-name">sk_buff of packet 1, and the memory it came in</p>
<div class="sp-memory"><span class="sp-free">free</span><span>Ethernet</span><span${here("ip")}>IP</span><span${here("tcp")}>TCP</span><span class="sp-payload${stage === "program" ? " sp-here" : ""}">payload 1</span></div>
<p class="sp-name"><code>frags</code>: addresses of the other payloads</p>
<div class="sp-cells"><i class="sp-none"></i>${cells(2, m.frags[0])}</div></div>
${next.join("")}`;
}

export function factsHtml(packets: number, stage: Stage): string {
  const m = merged(packets, stage);
  return `<span><code>data</code> at byte <b>${m.data}</b></span> <span><b>${count(m.len)}</b> bytes left to read</span>`;
}

const radio = (value: Stage, label: string) => `<label><input type="radio" name="skb-stage" value="${value}"${value === "ip" ? " checked" : ""} disabled> ${label}</label>`;

export function render(): string {
  return `<div class="sp-set"><label class="sp-slide"><span data-part="packets">${START} packets</span><input type="range" name="n" min="1" max="${MOST}" value="${START}" aria-label="Packets merged" disabled></label><div class="sp-stage" role="radiogroup" aria-label="Who has the buffer"><span>read by</span>${radio("ip", "IP")}${radio("tcp", "TCP")}${radio("program", "recv")}</div></div>
<p class="sp-facts" data-part="facts" aria-live="polite">${factsHtml(START, "ip")}</p>
<div class="sp-parts" data-part="parts">${partsHtml(START, "ip")}</div>`;
}
