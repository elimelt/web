import { fileStrip, inWords } from "../power-cut/draw.ts";
import { PIECES, result } from "./model.ts";

/** What the figure opens on: only the text is lost, and e2fsck finds nothing wrong. */
export const OPENS = [false, true, true, true, true];

export function resultHtml(landed: boolean[]): string {
  const { config, fsck } = result(landed);
  return `<p class="label">config after the power returns</p>${fileStrip(config, 8192)}<p class="says">${inWords(config)}</p>
<p class="label">e2fsck -fn</p><p class="fsck${fsck.length ? "" : " clean"}">${fsck.length ? fsck[0] : "finds nothing wrong"}</p>`;
}

export function render(): string {
  const ticks = PIECES.map(
    ([, what, where], i) =>
      `<label><input type="checkbox" name="p${i}"${OPENS[i] ? " checked" : ""} disabled><span>${what} <small>${where}</small></span></label>`,
  ).join("");
  return `<fieldset><legend>Which blocks reached the disk?</legend>${ticks}</fieldset><div data-part="result" aria-live="polite">${resultHtml(OPENS)}</div>`;
}
