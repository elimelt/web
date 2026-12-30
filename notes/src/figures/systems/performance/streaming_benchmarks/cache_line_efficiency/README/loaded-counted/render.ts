import { loaded, rows, SPAN, STEP } from "./model.ts";
import type { Row } from "./model.ts";

const bytes = (row: Row): string => {
  const path = (on: boolean): string =>
    Array.from({ length: SPAN }, (_, b) => (loaded(row, b) === on ? `M${b + 0.1} 0h.8v10h-.8z` : "")).join("");
  return `<path class="lc-idle" d="${path(false)}"/><path class="lc-loaded" d="${path(true)}"/>`;
};

const counted = (row: Row): string => [0, STEP].map((at) => `<path class="lc-counted" d="M${at + 0.1} 0h${row.counts - 0.7}v4h-${row.counts - 0.7}z"/>`).join("");

const strip = (cls: string, height: number, body: string): string => `<svg class="${cls}" viewBox="0 0 ${SPAN} ${height}" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`;

export function render(): string {
  const body = rows
    .map(
      (r) => `<div class="lc-row"><p><span><code>${r.name}</code> ${r.as}</span><span class="lc-says"><b class="lc-l">loads ${r.loads}</b> <b class="lc-c">counts ${r.counts}</b></span></p>
${strip("lc-bytes", 10, bytes(r))}${strip("lc-bar", 4, counted(r))}</div>`,
    )
    .join("\n");
  return `${body}
<div class="lc-axis" aria-hidden="true"><span>byte 0</span><span><span>64, the next step</span><span>128</span></span></div>`;
}
