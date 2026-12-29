// Markup for the scheduler's time line: 16 slots for warps, and below them, on
// the same clock, how full the scheduler's issue slot and its share of the memory are.

import { BUSY, ISSUES, LATENCY, MEASURE, simulate, SLOTS, WARM, type Loop, type Rule, type Run } from "./model.ts";

export const SPAN = 2000;
const ROW = 10;
const BIN = 10;

export const LOOPS: [Loop, string][] = [
  ["add", "c = a + b"],
  ["add_v4", "the same, 16 bytes a load"],
  ["poly", "128 multiply-adds"],
];
export const RULES: Record<Rule, string> = {
  stay: "Prefer the oldest warp",
  turns: "Give each ready warp a turn",
};

export interface State {
  loop: Loop;
  W: number;
}

export const percent = (cycles: number): string => {
  const p = (cycles / MEASURE) * 100;
  return `${p < 2 ? p.toFixed(1) : p.toFixed(0)}%`;
};

const f = (v: number) => +v.toFixed(1);
const box = (x: number, y: number, w: number, h: number) => `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}z`;

/** Paths for the warps' rows, the scheduler and the memory. */
export function paths(run: Run, W: number) {
  const trace = run.trace!;
  const out = { wait: "", busy: "", issue: "", scheduler: "", memory: "" };
  const total = new Array<number>(SPAN / BIN).fill(0);
  for (let w = 0; w < W; w++) {
    const row = trace.subarray(w * SPAN, (w + 1) * SPAN);
    for (let a = 0, b = 0; a < SPAN; a = b) {
      const works = row[a] >= BUSY;
      while (b < SPAN && row[b] >= BUSY === works) b++;
      if (works) out.busy += box(a, w * ROW + 1, b - a, ROW - 2);
      else out.wait += box(a, w * ROW + ROW / 2 - 0.5, b - a, 1);
    }
    for (let k = 0; k < total.length; k++) {
      let n = 0;
      for (let t = k * BIN; t < (k + 1) * BIN; t++) if (row[t] === ISSUES) n++;
      total[k] += n;
      const h = (n / BIN) * (ROW - 2);
      if (n) out.issue += box(k * BIN, (w + 1) * ROW - 1 - h, BIN, h);
    }
  }
  total.forEach((n, k) => { if (n) out.scheduler += box(k * BIN, 1 - n / BIN, BIN, n / BIN); });
  for (const [a, b] of run.transfers!) {
    const from = Math.max(0, a);
    out.memory += box(from, 0, Math.min(SPAN, b) - from, 1);
  }
  return out;
}

const svg = (cls: string, height: number, inner: string) => `<div class="${cls}"><svg viewBox="0 0 ${SPAN} ${height}" preserveAspectRatio="none" aria-hidden="true">${inner}</svg></div>`;

/** Lines that stand for the empty slots. */
const empty = (W: number) => Array.from({ length: SLOTS - W }, (_, k) => box(0, (W + k) * ROW + 1, SPAN, ROW - 2)).join("");

export function pane({ loop, W }: State, rule: Rule): string {
  const run = simulate(loop, W, LATENCY, rule, { trace: { from: WARM, len: SPAN } });
  const p = paths(run, W);
  const issue = percent(run.issued);
  const memory = percent(run.busy);
  return `<div class="wt-pane" role="img" aria-label="${W} ${W === 1 ? "warp" : "warps"}: the scheduler issues in ${issue} of cycles and the memory is busy in ${memory}">
<span class="wt-name">16 slots<br>for warps</span>${svg("wt-slots", SLOTS * ROW, `<path class="wt-empty" d="${empty(W)}"/><path class="wt-wait" d="${p.wait}"/><path class="wt-busy" d="${p.busy}"/><path class="wt-issue" d="${p.issue}"/>`)}<small class="wt-share">busy</small>
<span class="wt-name">Scheduler</span>${svg("wt-track", 1, `<path class="wt-issue" d="${p.scheduler}"/>`)}<b class="wt-orange">${issue}</b>
<span class="wt-name">Memory</span>${svg("wt-track", 1, `<path class="wt-memory" d="${p.memory}"/>`)}<b class="wt-blue">${memory}</b>
<span></span><small class="wt-axis"><span>0</span><span>2,000 cycles, about 1 µs</span></small><span></span>
</div>`;
}

const slider = (W: number) => `<label class="wt-warps"><span>Warps <output name="count">${W}</output></span><input type="range" name="warps" min="1" max="${SLOTS}" step="1" value="${W}" aria-label="Warps on this scheduler" disabled></label>`;

const key = `<p class="wt-key"><span><i class="wt-k-issue"></i>issues</span><span><i class="wt-k-busy"></i>ready, or waiting for arithmetic</span><span><i class="wt-k-wait"></i>waits for a load</span></p>`;

export function render(state: State, rules?: boolean): string {
  if (rules) {
    const one = (r: Rule) => `<div class="wt-half"><p class="wt-rule">${RULES[r]}</p><div data-part="${r}">${pane(state, r)}</div></div>`;
    return `<div class="wt-pair">${one("stay")}${one("turns")}</div><div class="wt-controls">${slider(state.W)}</div>${key}`;
  }
  const loops = LOOPS.map(([k, name]) => `<button type="button" name="loop" value="${k}" aria-pressed="${k === state.loop}" disabled>${name}</button>`).join("");
  return `<div class="wt-controls">${slider(state.W)}<div class="wt-loops" role="group" aria-label="Loop">${loops}</div></div><div data-part="stay">${pane(state, "stay")}</div>${key}<p class="wt-note">A simulation of one of an H100's 528 schedulers. Percentages are over 10,000 cycles.</p>`;
}
