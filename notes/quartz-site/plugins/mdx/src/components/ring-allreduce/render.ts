// Markup for the ring AllReduce stepper. The build renders step 0 with the
// controls disabled; the client redraws the same parts from these functions.

import { esc } from "../../shared/format";
import { ALGOS, algoKey, BIG, columnSum, full, LABELS, measured, modelTime, nKey, run, RATE, WORKERS, type Algo, type Step } from "./model";

export interface Props {
  algo?: unknown;
  n?: unknown;
}

/** 0.75, 1.5, 0.67: up to two decimals, no trailing zeros. */
export const frac = (x: number): string => String(Math.round(x * 100) / 100);

export function phase(algo: Algo, n: number, steps: Step[], i: number): string {
  const total = steps.length - 1;
  const head = `Step ${i} of ${total}`;
  const st = steps[i];
  const others = n === 2 ? "W1" : `W1 to W${n - 1}`;
  switch (st.phase) {
    case "start":
      return algo === "ring"
        ? `${head}. Each worker holds its own gradient, split into ${n} chunks. The workers form a ring, W${n - 1} sending to W0.`
        : `${head}. Each worker holds its own gradient, split into ${n} chunks. W0 acts as the parameter server.`;
    case "reduce-scatter":
      return i === n - 1
        ? `${head}, ReduceScatter. Each worker adds the chunk from its left neighbour; now each holds one chunk summed over ${n === 2 ? "both" : `all ${n}`} workers.`
        : `${head}, ReduceScatter. Each worker sends one chunk to its right neighbour, which adds it to its own copy.`;
    case "all-gather":
      return i === total
        ? `${head}, AllGather. The last summed chunks arrive; every worker holds the full sum.`
        : `${head}, AllGather. Each worker passes a summed chunk to its right neighbour, which overwrites its copy.`;
    case "reduce":
      return `${head}, reduce. ${others} send${n === 2 ? "s" : ""} ${n === 2 ? "both" : `all ${n}`} chunks to W0, which adds them.`;
    case "broadcast":
      return `${head}, broadcast. W0 sends the summed buffer back to ${n === 2 ? "W1" : "every other worker"}.`;
  }
}

export function grid(n: number, st: Step): string {
  const sending = new Set<string>();
  const receiving = new Set<string>();
  for (const t of st.transfers) {
    for (const c of t.chunks) {
      sending.add(`${t.from},${c}`);
      receiving.add(`${t.to},${c}`);
    }
  }
  const out: string[] = [`<div class="ar-corner"></div>`];
  for (let c = 0; c < n; c++) out.push(`<div class="ar-ch">c${c}</div>`);
  for (let w = 0; w < n; w++) {
    out.push(`<div class="ar-w">W${w}</div>`);
    for (let c = 0; c < n; c++) {
      const cell = st.grid[w][c];
      let k = 0;
      for (let b = cell.mask; b; b &= b - 1) k++;
      const cls = ["ar-cell", cell.mask === full(n) ? "ar-full" : "", receiving.has(`${w},${c}`) ? "ar-recv" : sending.has(`${w},${c}`) ? "ar-sent" : ""]
        .filter(Boolean)
        .join(" ");
      out.push(`<div class="${cls}"><b>${cell.value}</b><small>${k}/${n}</small></div>`);
    }
  }
  out.push(`<div class="ar-w ar-sumlabel">sum</div>`);
  for (let c = 0; c < n; c++) out.push(`<div class="ar-sum">${columnSum(n, c)}</div>`);
  return out.join("");
}

export function moves(st: Step, n: number): string {
  if (st.transfers.length === 0) return `<span class="ar-none">No messages yet.</span>`;
  return st.transfers
    .map((t) => {
      const what = t.chunks.length === n && n > 1 ? "all" : `c${t.chunks[0]}`;
      return `<span class="ar-move">W${t.from}→W${t.to} ${what}</span>`;
    })
    .join("");
}

/**
 * W0's own counts. In the ring every NIC carries the same load; in the
 * parameter server W0's NIC is the one whose traffic sets the time.
 */
export function meters(algo: Algo, n: number, st: Step): string {
  const who = algo === "ring" ? "Each NIC" : "W0's NIC";
  return `${who} so far: sent <b>${frac(st.sent[0] / n)} M</b>, received <b>${frac(st.recv[0] / n)} M</b>. Bandwidth-model time: <b>${frac(st.time)} M/B</b>.`;
}

export function measuredLine(algo: Algo, n: number): string {
  const m = measured(algo, n);
  if (!m) return "&nbsp;";
  const other = measured(algo === "ring" ? "ps" : "ring", n);
  const model = (a: Algo) => ((modelTime(a, n) * BIG) / RATE).toFixed(2);
  const pair = other
    ? `${LABELS[algo].toLowerCase()} ${m.median.toFixed(2)} s, ${LABELS[other.algo].toLowerCase()} ${other.median.toFixed(2)} s (model ${model(algo)} s and ${model(other.algo)} s)`
    : `${m.median.toFixed(2)} s (model ${model(algo)} s)`;
  return `Measured, ${n} processes, M = 64 MiB, each NIC paced to ${RATE / 1e6} MB/s: ${pair}, medians of ${m.runs} runs.`;
}

export function render(props: Props = {}): string {
  const algo = algoKey(props.algo);
  const n = nKey(props.n);
  const steps = run(algo, n);
  const st = steps[0];
  const algoButtons = ALGOS.map((a) => `<button type="button" name="algo-${a}" aria-pressed="${a === algo}" disabled>${LABELS[a]}</button>`).join("");
  const nButtons = WORKERS.map((k) => `<button type="button" name="n-${k}" aria-pressed="${k === n}" aria-label="${k} workers" disabled>${k}</button>`).join("");
  return `<figure class="ar" data-algo="${algo}" data-n="${n}">
<div class="ar-controls">
<div class="ar-group" role="group" aria-label="Algorithm">${algoButtons}</div>
<div class="ar-group" role="group" aria-label="Workers"><span class="ar-label">Workers</span>${nButtons}</div>
</div>
<p class="ar-phase" data-part="phase" aria-live="polite">${esc(phase(algo, n, steps, 0))}</p>
<div class="ar-grid" data-part="grid" style="--ar-n: ${n}">${grid(n, st)}</div>
<div class="ar-moves" data-part="moves">${moves(st, n)}</div>
<p class="ar-meters" data-part="meters">${meters(algo, n, st)}</p>
<div class="ar-nav"><button type="button" name="back" disabled>Back</button><button type="button" name="next" disabled>Next</button><button type="button" name="reset" disabled>Reset</button></div>
<ul class="ar-legend" aria-label="Legend"><li><span class="ar-key ar-key-sent"></span><span>sent this step</span></li><li><span class="ar-key ar-key-recv"></span><span>received this step</span></li><li><span class="ar-key ar-key-full"></span><span>sum of all workers</span></li></ul>
<p class="ar-measured" data-part="measured">${measuredLine(algo, n)}</p>
<figcaption>Simulation of the two algorithms on small integer gradients. Each cell is one chunk of a worker's buffer: its running sum, and how many workers' values it contains. The bottom row is the sum every worker must end with. M is the buffer size and B each NIC's bandwidth in each direction; a step lasts as long as its busiest NIC needs. The measured line replays real runs of the loopback TCP harness.</figcaption>
</figure>`;
}
