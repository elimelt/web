import { CONTROLLER, LINK, PLACES, type Reads, THREADS, WANT, flow, nodeOf } from "./model.ts";

export interface State {
  home: number[];
  reads: Reads;
  /** GB/s a thread reads from local memory when nothing is full. */
  want: number;
}
export const WANTS = [5, 20];
export const START: State = { home: PLACES.one, reads: "own", want: WANT };

const gb = (v: number): string => `${Math.round(v)}`;
const pct = (v: number, of: number): string => `${Math.min(100, (100 * v) / of).toFixed(1)}%`;

const block = (n: number, i: number): string =>
  `<button type="button" class="pg-n${n}" data-block="${i}" aria-label="Block ${i + 1}, on node ${n}. Move it" disabled>${n}</button>`;

export function parts(s: State): Record<string, string> {
  const r = flow(s.home, s.reads, s.want);
  const thread = (i: number) =>
    `<li class="pg-n${nodeOf(i)}"><span class="pg-bar"><em style="height:${pct(s.want, WANTS[1])}"></em><i style="height:${pct(r.speed[i], WANTS[1])}"></i></span><b>${r.speed[i].toFixed(1)}</b></li>`;
  const load = (words: string, v: number, cap: number, cls = "") =>
    `<li class="${cls}${v > cap - 1e-6 ? " pg-full" : ""}"><span>${words}</span><em><i style="width:${pct(v, cap)}"></i></em><b>${gb(v)} of ${cap}${v > cap - 1e-6 ? ", full" : ""}</b></li>`;
  return {
    blocks: s.home.map(block).join(""),
    threads: Array.from({ length: THREADS }, (_, i) => thread(i)).join(""),
    loads:
      load("memory of node 0", r.memory[0], CONTROLLER, "pg-n0") +
      load("memory of node 1", r.memory[1], CONTROLLER, "pg-n1") +
      load("link, to node 0", r.link[0], LINK) +
      load("link, to node 1", r.link[1], LINK),
    total: `<b>${gb(r.total)} GB/s</b> in total, ${Math.round(100 * r.remote)}% of it from the other node`,
    want: `${s.want} GB/s`,
  };
}

export function render(s: State = START): string {
  const p = parts(s);
  const radio = (v: Reads, words: string) => `<label><input type="radio" name="reads" value="${v}"${s.reads === v ? " checked" : ""} disabled /> ${words}</label>`;
  return `<p class="pg-head">One array in 16 blocks, labelled with the node of each</p>
<div class="pg-blocks" data-part="blocks">${p.blocks}</div>
<ol class="pg-threads" data-part="threads">${p.threads}</ol>
<div class="pg-nodes"><span>4 threads on node 0</span><span>4 threads on node 1</span></div>
<fieldset class="pg-reads"><legend>Each thread reads</legend>${radio("own", "the two blocks above it")}${radio("all", "the whole array")}</fieldset>
<label class="pg-want"><span>Demand of each thread, with local memory</span> <output data-part="want-out">${p.want}</output><input type="range" name="want" min="${WANTS[0]}" max="${WANTS[1]}" step="1" value="${s.want}" disabled /></label>
<ul class="pg-loads" data-part="loads">${p.loads}</ul>
<p class="pg-total" data-part="total" aria-live="polite">${p.total}</p>`;
}
