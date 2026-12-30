// The map, one button a cell, and the estimates behind the chosen cell.

import { timeText } from "../model.ts";
import { type Algo, GPUS, SIZES, estimates, sizeText } from "./model.ts";

const LOOK: Record<Algo, { letter: string; c: string; name: string }> = {
  Ring: { letter: "R", c: "orange", name: "Ring" },
  Tree: { letter: "T", c: "blue", name: "Tree" },
  NVLS: { letter: "S", c: "purple", name: "Switch" },
  NVLSTree: { letter: "S", c: "purple", name: "Switch, then tree" },
};

export interface State {
  gpus: number;
  size: number;
  useSwitch: boolean;
}
export const START: State = { gpus: 128, size: 2 ** 20, useSwitch: false };

const short = (bytes: number): string => sizeText(bytes).replace(/ (.).*/, "$1");
const n = (x: number): string => x.toLocaleString("en-US");

export function look(st: State): { letter: string; c: string; label: string; on: boolean }[] {
  return [...GPUS].reverse().flatMap((gpus) =>
    SIZES.map((size) => {
      const best = LOOK[estimates(gpus, size, st.useSwitch)[0].algo];
      return { letter: best.letter, c: best.c, label: `${n(gpus)} GPUs, ${sizeText(size)}: ${best.name}`, on: gpus === st.gpus && size === st.size };
    }),
  );
}

export function detail(st: State): string {
  const all = estimates(st.gpus, st.size, st.useSwitch);
  const longest = Math.max(...all.map((e) => e.steps + e.bytes));
  const rows = all
    .map((e) => {
      const l = LOOK[e.algo];
      const pct = (v: number) => ((v / longest) * 100).toFixed(1);
      return `<div class="tm-row" style="--way:var(--c-${l.c})"><span class="tm-name">${l.name} <small>${e.proto}</small></span><span class="tm-bar"><i class="gi-steps" style="width:${pct(e.steps)}%"></i><i class="gi-bytes" style="width:${pct(e.bytes)}%"></i></span><span class="tm-time">${timeText(e.steps + e.bytes)}</span></div>`;
    })
    .join("");
  return `<p class="tm-at"><b>${sizeText(st.size)} on ${n(st.gpus)} GPUs.</b> Striped is delays, solid is moving bytes.</p>${rows}`;
}

export function render(): string {
  const cells = look(START);
  const rows = [...GPUS]
    .reverse()
    .map((g, r) => {
      const line = SIZES.map((_, c) => {
        const x = cells[r * SIZES.length + c];
        return `<button type="button" class="tm-cell" style="--way:var(--c-${x.c})" aria-label="${x.label}" aria-pressed="${x.on}" tabindex="${x.on ? 0 : -1}" disabled>${x.letter}</button>`;
      }).join("");
      return `<span class="tm-gpus">${n(g)}</span>${line}`;
    })
    .join("");
  const axis = SIZES.map((s) => `<span class="tm-size">${short(s)}</span>`).join("");
  return `<p class="tm-title">Fastest AllReduce by NCCL's estimate: <b>R</b>ing<span data-part="or"> or <b>T</b>ree</span>. Press a cell for its times.</p>
<div class="tm-map" style="--cols:${SIZES.length}">${rows}<span class="tm-gpus">GPUs</span>${axis}</div>
<p class="tm-axis">bytes per GPU</p>
<label class="tm-switch"><input type="checkbox" name="switch" disabled> Let the NVLink switch do the adding</label>
<div class="tm-detail" data-part="detail" aria-live="polite">${detail(START)}</div>`;
}
