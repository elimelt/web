import { BATCHED, PRINTED, marks, type Mark } from "./model.ts";

const MARK: Record<Mark, string> = {
  printed: '<i class="po-yes" role="img" aria-label="printed">✓</i>',
  never: '<i class="po-no" role="img" aria-label="never printed">×</i>',
};

/** Both columns have as many rows, so that they end at the same height. */
const rows = (lines: string[], how?: Mark[]): string => BATCHED.map((_, i) => `<li>${lines[i] ? `<code>${lines[i]}</code>${how ? MARK[how[i]] : ""}` : ""}</li>`).join("");

export function render(): string {
  return `<div class="po-boxes"><div><h4>One operation at a time</h4><ol>${rows(BATCHED, marks(BATCHED))}</ol></div><div><h4>Printed by Java</h4><ol>${rows(PRINTED)}</ol></div></div>
<p class="po-key">Lines marked × are never printed.</p>`;
}
