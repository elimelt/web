// Markup for the rank plot: one line per rank, accuracy to the right. The
// numbers stand in columns of their own, clear of the dots and lines.

import { full, head, rows, type Spread } from "./model.ts";

const LOW = 30;
const HIGH = 80;
const x = (v: number): string => `${(((v - LOW) / (HIGH - LOW)) * 100).toFixed(2)}%`;
const at = (s: Spread): string => s.mean.toFixed(1);

const mark = (kind: string, s: Spread): string =>
  `<i class="tr-range tr-${kind}" style="left:${x(s.min)};width:calc(${x(s.max)} - ${x(s.min)})"></i><i class="tr-dot tr-${kind}" style="left:${x(s.mean)}"></i>`;
const ref = (s: Spread, words: string): string => `<span class="tr-ref" style="right:calc(100% - ${x(s.mean)})">${words} ${at(s)}</span>`;

export function render(): string {
  const line = (r: (typeof rows)[number]) =>
    `<div class="tr-row"><span class="tr-rank">${r.rank}</span><div class="tr-track">${mark("lora", r.lora)}${mark("cut", r.cut)}</div><b>${at(r.lora)}</b><span>${at(r.cut)}</span></div>`;
  return `<div class="tr-plot" role="img" aria-label="${rows.map((r) => `Rank ${r.rank}: LoRA ${at(r.lora)}%, full update cut to that rank ${at(r.cut)}%.`).join(" ")} Full fine-tuning ${at(full)}%, new output layer only ${at(head)}%.">
<div class="tr-row tr-refs"><span class="tr-rank">rank</span><div class="tr-track">${ref(full, "full fine-tune")}${ref(head, "output layer only")}</div><b>LoRA</b><span>cut</span></div>
${rows.map(line).join("\n")}
<div class="tr-lines"><div><u style="left:${x(head.mean)}"></u><u class="tr-full" style="left:${x(full.mean)}"></u></div></div>
</div>
<p class="tr-key"><span><i class="tr-dot tr-lora"></i> LoRA trained at this rank</span> <span><i class="tr-dot tr-cut"></i> full fine-tune, truncated (cut) to this rank</span></p>
<p class="tr-key">Accuracy in %, mean and range of five seeds. A small image classifier, not a language model.</p>`;
}
