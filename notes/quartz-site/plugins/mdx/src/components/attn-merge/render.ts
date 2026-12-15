// Build-time markup for the online-softmax figure. The build reads the same
// recorded rows the browser fetches (figure.json, written by measure.py), so
// the page shows the finished figure before any script runs.

import data from "../../../../../../content/ml/serving-systems/attention-kernels/figure.json";
import { esc } from "../../shared/format";
import { decodeRow, type RowData } from "./model";
import { BLOCKS, SPLITS, draw, rowLabel, type Mode, type ViewState } from "./view";

export const SRC = "/ml/serving-systems/attention-kernels/figure.json";
export const ROWS = ["late-max", "typical"] as const;

export function initialState(props: Record<string, unknown>): ViewState {
  const mode = (["stream", "fa4", "split"].includes(String(props.preset)) ? props.preset : "stream") as Mode;
  const rowKey = ROWS.includes(props.row as any) ? String(props.row) : "late-max";
  const block = BLOCKS.includes(Number(props.block)) ? Number(props.block) : 32;
  const splits = SPLITS.includes(Number(props.splits)) ? Number(props.splits) : 4;
  const keys = (data as Record<string, RowData>)[rowKey].keys;
  const last = Math.ceil(keys / block) - 1;
  const step = props.step === undefined ? last : Math.max(0, Math.min(last, Number(props.step)));
  return { mode, rowKey, block, step, splits };
}

const seg = (name: string, label: string, items: { v: string; t: string }[], chosen: string) =>
  `<div class="am-seg" role="group" aria-label="${label}"><span class="am-glabel">${label}</span>` +
  items.map((i) => `<button type="button" name="${name}" data-v="${i.v}" aria-pressed="${i.v === chosen}" disabled>${esc(i.t)}</button>`).join("") +
  `</div>`;

export function render(props: Record<string, unknown> = {}): string {
  const st = initialState(props);
  const rows = data as Record<string, RowData>;
  const row = decodeRow(rows[st.rowKey]);
  const out = draw(row, st);
  const rowItems = ROWS.map((k) => ({ v: k, t: rowLabel(decodeRow(rows[k])) }));
  const steps = Math.ceil(row.keys / st.block);
  const controls =
    st.mode === "split"
      ? seg("splits", "Chunks", SPLITS.map((s) => ({ v: String(s), t: String(s) })), String(st.splits))
      : seg("block", "Block", BLOCKS.map((b) => ({ v: String(b), t: String(b) })), String(st.block)) +
        `<label class="am-slider"><span>Blocks read <output name="step-out">${st.step + 1}</output></span>` +
        `<input type="range" name="step" min="0" max="${steps - 1}" step="1" value="${st.step}" aria-label="blocks read" disabled></label>`;
  const legend =
    st.mode === "split"
      ? `<span class="am-key am-key-done">logit</span><span class="am-key am-key-cmax">chunk max m<sub>i</sub></span><span class="am-key am-key-ref">final output</span>`
      : `<span class="am-key am-key-done">read</span><span class="am-key am-key-cur">this block</span><span class="am-key am-key-m">reference m</span>` +
        (st.mode === "fa4" ? `<span class="am-key am-key-true">true running max</span>` : "") +
        `<span class="am-key am-key-ref">final output</span>`;
  const caption = esc(String(props.caption ?? ""));
  return [
    `<figure class="am" data-src="${SRC}" data-mode="${st.mode}" data-row="${st.rowKey}" data-block="${st.block}" data-step="${st.step}" data-splits="${st.splits}">`,
    `<div class="am-controls">${seg("row", "Row", rowItems, st.rowKey)}${controls}</div>`,
    `<div class="am-legend" aria-hidden="true">${legend}</div>`,
    `<div data-part="chart">${out.chart}</div>`,
    `<div data-part="strip">${out.strip}</div>`,
    `<div class="am-readout" data-part="readout" aria-live="polite">${out.readout}</div>`,
    caption ? `<figcaption>${caption}</figcaption>` : "",
    `</figure>`,
  ].join("");
}
