// Markup for the rank plot: one line per rank, accuracy to the right. Text is
// HTML, so it keeps its size on a phone.

import { full, head, rows, type Spread } from "./model.ts";

const LOW = 30;
const HIGH = 80;
const x = (v: number): string => `${(((v - LOW) / (HIGH - LOW)) * 100).toFixed(2)}%`;
const at = (s: Spread): string => s.mean.toFixed(1);

const mark = (kind: string, s: Spread, words: string): string =>
  `<i class="tr-range tr-${kind}" style="left:${x(s.min)};width:calc(${x(s.max)} - ${x(s.min)})"></i><i class="tr-dot tr-${kind}" style="left:${x(s.mean)}"></i><span class="tr-value tr-${kind}" style="left:${x(s.mean)}">${words}</span>`;

export function render(): string {
  // From rank 16 on the two are too close for a number each.
  const line = (r: (typeof rows)[number]) =>
    `<div class="tr-row"><span class="tr-rank">${r.rank}</span><div class="tr-track">${mark("cut", r.cut, r.rank < 16 ? at(r.cut) : "")}${mark("lora", r.lora, r.rank < 16 ? at(r.lora) : "")}</div></div>`;
  return `<div class="tr-plot" role="img" aria-label="${rows.map((r) => `Rank ${r.rank}: LoRA ${at(r.lora)}%, full update cut to that rank ${at(r.cut)}%.`).join(" ")} Full fine-tuning ${at(full)}%, new output layer only ${at(head)}%.">
<div class="tr-row tr-refs"><span class="tr-rank">rank</span><div class="tr-track"><b class="tr-ref tr-ref-head" style="left:${x(head.mean)}">output layer<br>only ${at(head)}</b><b class="tr-ref" style="left:${x(full.mean)}">full<br>${at(full)}</b></div></div>
${rows.map(line).join("\n")}
<div class="tr-lines"><u style="left:${x(head.mean)}"></u><u style="left:${x(full.mean)}"></u></div>
</div>
<p class="tr-key"><span><i class="tr-dot tr-lora"></i> LoRA trained at this rank</span> <span><i class="tr-dot tr-cut"></i> full fine-tune, cut to this rank</span></p>
<p class="tr-key">Accuracy in %, mean and range of five seeds. A small image classifier, not a language model.</p>`;
}
