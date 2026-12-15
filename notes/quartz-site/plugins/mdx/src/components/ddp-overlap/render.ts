// Markup for the DDP overlap figure: a lane of gradient-ready times (one
// segment per parameter, from the previous gradient to this one, shaded by
// the bucket the parameter belongs to), lanes of bucket AllReduces from
// launch to completion (gloo runs up to two at once), the time after the last
// gradient during which backward waits on communication, and the recorded
// step time. The build renders the finished figure; client.ts redraws it when
// another bucket size is chosen.

import { esc, num } from "../../shared/format";
import { CAP_TEXT, KEYS, LABELS, REPLAY, horizon, keyOf, lanes, layerOf, type Key } from "./model";

export interface Props {
  cap?: string;
  caption?: string;
}

const ms = (x: number) => `${num(x, x >= 100 ? 0 : 1)} ms`;
const range = (s: { mean: number; min: number; max: number }) => `${num(s.mean, 0)} ms (${num(s.min, 0)} to ${num(s.max, 0)})`;

export function chartHtml(key: Key): string {
  const L = lanes(key);
  const H = horizon() * 1.02;
  const pct = (t: number) => `${((Math.max(0, t) / H) * 100).toFixed(3)}%`;
  // drawn in every lane: the time backward spends after its last gradient, waiting on AllReduces
  const overlay = `<span class="ddpo-exposed" style="left:${pct(L.lastReady)};width:${pct(L.exposed)}" title="${esc(`backward waits ${num(L.exposed, 1)} ms for communication after the last gradient`)}"></span><span class="ddpo-line" style="left:${pct(L.lastReady)}"></span><span class="ddpo-line ddpo-end" style="left:${pct(L.bwdEnd)}"></span>`;
  const segs = L.compute
    .map((s) => {
      const title = `${s.name} (${layerOf(s.name)}): gradient ready at ${num(s.end, 1)} ms, bucket ${s.bucket}`;
      return `<span class="ddpo-seg ddpo-c${s.bucket % 2}" style="left:${pct(s.start)};width:${pct(s.end - s.start)}" title="${esc(title)}"></span>`;
    })
    .join("");
  // block boundaries: the last gradient of each block, labelled when there is room
  const marks: string[] = [];
  let prevEnd = 0;
  for (let i = 0; i < L.compute.length; i++) {
    const s = L.compute[i];
    const next = L.compute[i + 1];
    if (!next || layerOf(next.name) !== layerOf(s.name)) {
      const label = layerOf(s.name).replace("block ", "");
      const wide = (s.end - prevEnd) / H > 0.035;
      marks.push(`<span class="ddpo-tick" style="left:${pct(s.end)}">${wide ? `<em style="right:0">${esc(label)}</em>` : ""}</span>`);
      prevEnd = s.end;
    }
  }
  const commRows: string[] = [];
  for (let r = 0; r < L.rows; r++) {
    const bars = L.comm
      .filter((b) => b.row === r)
      .map((b) => {
        const w = b.finish - b.launch;
        const title = `bucket ${b.bucket}: ${b.params} parameters, ${num(b.mib, 2)} MiB; AllReduce from ${num(b.launch, 1)} to ${num(b.finish, 1)} ms`;
        const label = w / H > 0.05 ? `${b.bucket}` : "";
        return `<span class="ddpo-bar ddpo-c${b.bucket % 2}" style="left:${pct(b.launch)};width:${pct(w)}" title="${esc(title)}">${label}</span>`;
      })
      .join("");
    commRows.push(
      `<div class="ddpo-row"><span class="ddpo-name">${r === 0 ? "AllReduce" : ""}</span><div class="ddpo-track ddpo-comm">${bars}${overlay}</div></div>`,
    );
  }
  const step = [50, 100, 200, 250, 500].find((st) => H / st <= 8) ?? 1000;
  const ticks: string[] = [];
  for (let t = 0; t <= H; t += step) ticks.push(`<span style="left:${pct(t)}">${t}</span>`);
  return `<div class="ddpo-lanes">
<div class="ddpo-row"><span class="ddpo-name">Backward</span><div class="ddpo-track">${segs}${marks.join("")}${overlay}</div></div>
${commRows.join("\n")}
<div class="ddpo-row ddpo-axis"><span class="ddpo-name">ms</span><div class="ddpo-track">${ticks.join("")}</div></div>
</div>`;
}

export function readoutHtml(key: Key): string {
  const L = lanes(key);
  const s = REPLAY.configs[key].summary;
  const sizes = L.comm.map((b) => num(b.mib, b.mib >= 10 ? 0 : b.mib >= 1 ? 1 : 2));
  const sizeText = sizes.length > 8 ? `${sizes.slice(0, 4).join(", ")}, … , ${sizes.slice(-2).join(", ")}` : sizes.join(", ");
  return `<p><strong>${esc(LABELS[key])}</strong> (${esc(CAP_TEXT[key])}): ${L.comm.length} bucket${L.comm.length === 1 ? "" : "s"} of ${esc(sizeText)} MiB, in launch order.</p>
<p>This step: last gradient ready at ${ms(L.lastReady)}, backward returned at ${ms(L.bwdEnd)}, so ${ms(L.exposed)} of communication was exposed; whole step ${ms(L.stepEnd + L.forward)}.</p>
<p>All recorded steps (mean of per-launch medians, range over launches): step ${range(s.step)}, exposed ${range(s.exposed)}. Without DDP the backward pass took ${range(REPLAY.local_backward_ms)}; one AllReduce of all 97 MiB with no computation took ${range(REPLAY.comm_only_ms)}.</p>`;
}

export function buttonsHtml(key: Key, interactive: boolean): string {
  return KEYS.map(
    (k) => `<button type="button" name="cap" value="${k}" aria-pressed="${k === key}"${interactive ? "" : " disabled"}>${esc(LABELS[k])}</button>`,
  ).join("");
}

export function render(props: Props): string {
  const key = keyOf(props.cap);
  return `<figure class="ddpo" data-key="${esc(key)}">
<div class="ddpo-seg-group" role="group" aria-label="Bucket size">${buttonsHtml(key, false)}</div>
<div class="ddpo-legend" aria-hidden="true"><span class="ddpo-key ddpo-c0"></span><span class="ddpo-key ddpo-c1"></span>alternate buckets (a parameter's backward segment has its bucket's shade) <span class="ddpo-key ddpo-kexp"></span>backward waiting on communication. Recorded on rank 0 of 4 gloo processes on a 4-vCPU VM, ${esc(String(REPLAY.env.tokens_per_rank))} tokens per rank, torch ${esc(REPLAY.env.torch.split("+")[0])}.</div>
<div class="ddpo-chart" data-part="chart">${chartHtml(key)}</div>
<div class="ddpo-readout" data-part="readout">${readoutHtml(key)}</div>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
