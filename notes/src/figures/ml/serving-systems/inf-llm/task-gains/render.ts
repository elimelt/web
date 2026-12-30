// Two still dot plots, one a model. The scale is 0 to 100 in both.

import { HIDDEN, type Row, rows } from "./model.ts";

const row = ({ task, cut, infllm }: Row): string => {
  const [from, to] = cut < infllm ? [cut, infllm] : [infllm, cut];
  return `<tr class="tg-row"><th scope="row">${task}</th><td class="tg-track"><span><i style="left:${from}%;width:${(to - from).toFixed(1)}%"></i><b class="cut" style="left:${cut}%"></b><b style="left:${infllm}%"></b></span></td><td>${Math.round(cut)}</td><td><strong>${Math.round(infllm)}</strong></td></tr>`;
};

const group = (name: string): string => `<tr class="tg-group"><th scope="rowgroup" colspan="4">${name}</th></tr>`;

const panel = (name: string, all: Row[]): string => `<table>
<caption>${name}</caption>
<thead><tr><th scope="col"><span class="tg-hide">Task</span></th><td class="tg-scale"><span><u>0</u><u>score</u><u>100</u></span></td><th scope="col"><b class="cut"></b><span>alone</span></th><th scope="col"><b></b><span>InfLLM</span></th></tr></thead>
<tbody>${group("One thing hidden")}${all.slice(0, HIDDEN).map(row).join("")}</tbody>
<tbody>${group("A novel, or a list")}${all.slice(HIDDEN).map(row).join("")}</tbody>
</table>`;

export const render = (): string => panel("Mistral 7B, alone on 32,000 tokens", rows("mistral")) + panel("Llama-3 8B, alone on 8,000 tokens", rows("llama3"));
