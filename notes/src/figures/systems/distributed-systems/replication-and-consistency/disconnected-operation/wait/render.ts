import { count } from "#lib/format.ts";
import { LAST, rows, waitText, WAITS, type Row } from "./model.ts";

const H = 26;

export const path = (r: Row): string => r.bars.map(([x, n]) => `M${x} 0h${n}v${H}h${-n}z`).join("");
export const sentHtml = (r: Row): string => `<b>${count(r.sent)}</b> of ${count(r.records)} sent`;

export function render(): string {
  const body = rows(LAST)
    .map(
      (r) =>
        `<div class="lw-row" data-log="${r.key}"><div class="lw-label"><span>${r.name}</span><span class="lw-sent">${sentHtml(r)}</span></div><svg viewBox="0 0 ${r.records} ${H}" preserveAspectRatio="none" aria-hidden="true"><rect class="lw-all" width="${r.records}" height="${H}"/><path class="lw-bars" d="${path(r)}"/></svg></div>`,
    )
    .join("");
  return `<label class="lw-ctl"><span>Each record is <output data-part="say">${waitText(LAST)}</output></span><input type="range" name="wait" min="0" max="${LAST}" step="1" value="${LAST}" aria-label="How long a record waits before it is sent" aria-valuetext="${waitText(LAST)}" disabled><span class="lw-ends" aria-hidden="true"><span>at once</span><span>at the end</span></span></label>
${body}
<p class="lw-key"><i class="lw-k1"></i> sent <i class="lw-k2"></i> cancelled first, or never logged. Each bar runs from the first operation to the last.</p>`;
}
