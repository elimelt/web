// Markup of the ring: twelve records in a row, and under them what each wake read.
import { type Flag, type Outcome, run, type Sent, scene, type Stretch } from "./model.ts";

/** A quiet discard of record 4: the reader sleeps through every later event. */
export const START = "000n00000000";
export const SHOWN = 3;
const WORD: Record<Flag, string> = { "0": "0", n: "quiet", f: "force" };
const FULL: Record<Flag, string> = { "0": "0", n: "BPF_RB_NO_WAKEUP", f: "BPF_RB_FORCE_WAKEUP" };
const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;

export const callText = (s: Sent): string => `bpf_ringbuf_${s.discard ? "discard" : "submit"}(e, ${FULL[s.flag]});`;
export const labelOf = (s: Sent, i: number): string => `Record ${i + 1}, ${s.discard ? "discarded" : "submitted"}, flag ${WORD[s.flag]}`;
export const buttonHtml = (s: Sent, i: number): string => `<b>${i + 1}</b><i>${WORD[s.flag]}</i>`;

const stretchHtml = (s: Stretch): string => {
  const n = s.to - s.from;
  const text = s.read ? (n > 2 ? `wake, reads ${s.events}` : `${s.events}`) : n > 3 ? `asleep, ${s.events} waiting` : n > 1 ? "asleep" : `${s.events}`;
  return `<span class="${s.read ? "mr-read" : "mr-wait"}" style="grid-column:${s.from + 1}/${s.to + 1}">${text}</span>`;
};
export const stretchesHtml = (o: Outcome): string => o.stretches.map(stretchHtml).join("");
export const sumHtml = (o: Outcome): string =>
  `<b>${plural(o.wakes, "wake")}</b>, ${plural(o.delivered, "event")} read${o.waiting ? `, <b class="mr-bad">${o.waiting} never read</b>` : ""}`;

export function render(): string {
  const sent = scene(START);
  const o = run(sent);
  return (
    `<p class="mr-row">Records in the order they are sent, each with its wakeup flag</p>` +
    `<div class="mr-grid" data-part="sent">${sent.map((s, i) => `<button type="button" data-i="${i}" class="mr-b${s.discard ? " mr-gone" : ""}" aria-label="${labelOf(s, i)}" disabled>${buttonHtml(s, i)}</button>`).join("")}</div>` +
    `<p class="mr-row">Events read at each wakeup</p>` +
    `<div class="mr-grid mr-reads" data-part="reads">${stretchesHtml(o)}</div>` +
    `<div class="mr-foot"><span data-part="sum" role="status">${sumHtml(o)}</span><code data-part="call">${callText(sent[SHOWN])}</code>` +
    `<span class="mr-all"><button type="button" class="mr-b" data-all="0" disabled>all 0</button><button type="button" class="mr-b" data-all="n" disabled>all quiet</button></span></div>` +
    `<p class="mr-key">Dashed: reserved, then discarded, so the reader skips it. Tap a record to change its flag.</p>`
  );
}
