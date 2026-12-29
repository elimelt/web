// Markup for the datagram that two links cut: a strip on the first link, and
// on the second one row per packet, with the header fields the routers wrote.

import { count } from "#lib/format.ts";
import { HEADER, cross, whole, type Packet } from "./model.ts";

export const TOTAL = 4000;
export const MTU = { min: 1400, max: 1500 };
export const START = [1500, 1500];
const PAYLOAD = TOTAL - HEADER;
const pct = (n: number): string => `${((n / PAYLOAD) * 100).toFixed(2)}%`;

const box = (p: Packet) => `left:${pct(p.start)};width:${pct(p.size)}`;

export function stripHtml(packets: Packet[]): string {
  return packets.map((p) => `<i style="${box(p)}"></i>`).join("");
}

export function rowsHtml(packets: Packet[], lost: ReadonlySet<number>, live: boolean): string {
  return packets
    .map((p, i) => {
      const gone = lost.has(p.start);
      const says = `Packet ${i + 1}: total length ${p.size + HEADER}, offset ${p.start / 8}, more fragments ${p.more ? 1 : 0}`;
      return `<button type="button" class="fc-row${gone ? " fc-lost" : ""}" data-start="${p.start}" aria-pressed="${gone}" aria-label="${says}. Press to lose it."${live ? "" : " disabled"}><span>${p.size + HEADER}</span><span>${p.start / 8}</span><span>${p.more ? 1 : 0}</span><span class="fc-lane"><i style="${box(p)}"></i></span></button>`;
    })
    .join("");
}

export function resultHtml(packets: Packet[], lost: ReadonlySet<number>): string {
  const n = packets.length;
  const sent = `${n} packets on the last link.`;
  const kept = packets.filter((p) => !lost.has(p.start));
  if (whole(kept)) return `${sent} The host has every byte and delivers the datagram.`;
  const bytes = packets.filter((p) => lost.has(p.start)).reduce((s, p) => s + p.size, 0);
  if (!kept.length) return `${sent} <b class="fc-bad">None arrive.</b>`;
  return `${sent} <b class="fc-bad">${count(bytes)} payload bytes are missing, so the host throws away the other ${count(PAYLOAD - bytes)}.</b>`;
}

export function render(): string {
  const [a, b] = cross(TOTAL, START);
  const none = new Set<number>();
  const slider = (k: number, words: string) => `<label class="fc-link"><span>${words}, MTU <output data-part="mtu${k}">${START[k]}</output></span><input type="range" name="link${k}" min="${MTU.min}" max="${MTU.max}" step="4" value="${START[k]}" disabled></label>`;
  return `<div class="fc-strip fc-indent"><i style="left:0;width:100%"></i><span>${count(PAYLOAD)} bytes of payload</span></div>
${slider(0, "First link")}
<div class="fc-strip fc-indent" data-part="first">${stripHtml(a)}</div>
${slider(1, "Second link")}
<p class="fc-result" data-part="result" aria-live="polite">${resultHtml(b, none)}</p>
<div class="fc-head"><span>Length</span><span>Offset</span><span>MF</span></div>
<div class="fc-rows" data-part="rows">${rowsHtml(b, none, false)}</div>
<p class="fc-foot">Each piece sits where its bytes belong. The offset counts in units of 8 bytes. Press a packet to lose it.</p>`;
}
