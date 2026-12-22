// Markup for the DDP overlap figure, a static figure: one panel per bucket
// size, all on one time axis. Each panel has a lane of gradient production
// (shaded by the bucket each gradient belongs to), lanes of bucket AllReduces
// from launch to completion (gloo runs up to two at once), and the time after
// the last gradient during which backward waits on communication.

import { esc, num } from "../../shared/format";
import { KEYS, LABELS, REPLAY, horizon, lanes, type Key, type Lanes } from "./model";

export interface Props {
  caption?: string;
}

/** Contiguous stretches of the backward lane whose gradients belong to one bucket. */
export function runs(L: Lanes): { bucket: number; start: number; end: number; params: number }[] {
  const out: { bucket: number; start: number; end: number; params: number }[] = [];
  for (const s of L.compute) {
    const last = out[out.length - 1];
    if (last && last.bucket === s.bucket && Math.abs(last.end - s.start) < 1e-9) {
      last.end = s.end;
      last.params += 1;
    } else out.push({ bucket: s.bucket, start: s.start, end: s.end, params: 1 });
  }
  return out;
}

export function panelHtml(key: Key, H = horizon() * 1.02): string {
  const L = lanes(key);
  const pct = (t: number) => `${((Math.max(0, t) / H) * 100).toFixed(3)}%`;
  const overlay = `<span class="ddpo-exposed" style="left:${pct(L.lastReady)};width:${pct(L.exposed)}"></span><span class="ddpo-line" style="left:${pct(L.lastReady)}"></span><span class="ddpo-line ddpo-end" style="left:${pct(L.bwdEnd)}"></span>`;
  const segs = runs(L)
    .map((r) => `<span class="ddpo-seg ddpo-c${r.bucket % 2}" style="left:${pct(r.start)};width:${pct(r.end - r.start)}"></span>`)
    .join("");
  const commRows: string[] = [];
  for (let r = 0; r < L.rows; r++) {
    const bars = L.comm
      .filter((b) => b.row === r)
      .map((b) => {
        const title = `bucket ${b.bucket}: ${b.params} parameters, ${num(b.mib, 2)} MiB; AllReduce from ${num(b.launch, 1)} to ${num(b.finish, 1)} ms`;
        return `<span class="ddpo-bar ddpo-c${b.bucket % 2}" style="left:${pct(b.launch)};width:${pct(b.finish - b.launch)}" title="${esc(title)}"></span>`;
      })
      .join("");
    commRows.push(`<div class="ddpo-track ddpo-comm">${bars}${overlay}</div>`);
  }
  const n = L.comm.length;
  const label =
    `${LABELS[key]}: ${n} bucket${n === 1 ? "" : "s"}; the last gradient was ready at ${num(L.lastReady, 1)} ms, ` +
    `the first AllReduce launched at ${num(L.comm[0].launch, 1)} ms, and backward returned at ${num(L.bwdEnd, 1)} ms, ${num(L.exposed, 1)} ms later.`;
  return `<div class="ddpo-cfg" role="img" aria-label="${esc(label)}">
<p class="ddpo-head"><strong>${esc(LABELS[key])}</strong><span>${n} bucket${n === 1 ? "" : "s"}, ${num(L.exposed, 1)} ms exposed</span></p>
<div class="ddpo-track ddpo-bwd">${segs}${overlay}</div>
${commRows.join("\n")}
</div>`;
}

export function axisHtml(H = horizon() * 1.02): string {
  const step = [50, 100, 200, 250, 500].find((st) => H / st <= 8) ?? 1000;
  const ticks: string[] = [];
  for (let t = 0; t <= H; t += step) ticks.push(`<span style="left:${((t / H) * 100).toFixed(3)}%">${t}</span>`);
  return `<div class="ddpo-axis" aria-hidden="true">${ticks.join("")}<em>ms after backward starts</em></div>`;
}

export function render(props: Props = {}): string {
  const H = horizon() * 1.02;
  return `<figure class="ddpo">
<div class="ddpo-legend" aria-hidden="true"><span class="ddpo-key ddpo-c0"></span><span class="ddpo-key ddpo-c1"></span>gradients of alternate buckets <span class="ddpo-key ddpo-ar ddpo-c0"></span><span class="ddpo-key ddpo-ar ddpo-c1"></span>their AllReduces <span class="ddpo-key ddpo-kexp"></span>backward waiting on communication. Rank 0 of 4 gloo processes on a 4-vCPU VM, ${esc(String(REPLAY.env.tokens_per_rank))} tokens per rank, torch ${esc(REPLAY.env.torch.split("+")[0])}.</div>
<div class="ddpo-panels">
${KEYS.map((k) => panelHtml(k, H)).join("\n")}
</div>
${axisHtml(H)}
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
