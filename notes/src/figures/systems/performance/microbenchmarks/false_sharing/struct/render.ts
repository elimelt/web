import { FIELDS, bytes, declare, lines, parse, quiet, type Layout } from "./model.ts";

export const START = "000000";

export function linesHtml(at: Layout, live: boolean): string {
  let next = 0;
  return lines(at).map(({ fields, waits }, line) => {
    const cells = fields.map((i) => {
      const name = FIELDS[i]!.name;
      return `<span class="fs-cell${waits ? " fs-waits" : ""}"><button type="button" data-field="${i}" aria-label="${name}, line ${line + 1}, ${waits ? "has to wait" : "no wait"}. Press to move it to the next line."${live ? "" : " disabled"}>${name.replace("_", "_<br>")}</button></span>`;
    }).join("") + "<span></span>".repeat(8 - fields.length);
    const from = next;
    if (fields.length) next += 64;
    const where = fields.length ? `bytes ${from} to ${from + 63}` : "unused";
    const what = fields.length ? `<b class="${waits ? "fs-shared" : "fs-alone"}">${waits ? "both threads wait" : "nobody waits"}</b>` : "";
    return `<div class="fs-line${fields.length ? "" : " fs-empty"}"><p class="fs-cap"><span>${where}</span>${what}</p><div class="fs-cells">${cells}</div></div>`;
  }).join("");
}

export function say(at: Layout): string {
  const size = `<b>${bytes(at)} bytes</b>`;
  if (!quiet(at)) return `${size}, and threads still wait for each other.`;
  return bytes(at) > 192 ? `${size}, and nobody waits. It fits in less.` : `${size}, and nobody waits.`;
}

export const code = (at: Layout): string => declare(at).replace(/alignas\(64\)/g, "<b>$&</b>");

export function render(): string {
  const at = parse(START);
  return `<p class="ft-roles"><span><code>sock</code>, <code>cfg</code>: both threads read</span> <span><code>rx_</code>: the receiver adds</span> <span><code>tx_</code>: the sender adds</span></p>
<div class="ft-body"><div data-part="lines">${linesHtml(at, false)}</div>
<div class="ft-side"><pre data-part="code">${code(at)}</pre></div></div>
<p class="ft-say" data-part="say" aria-live="polite">${say(at)}</p>`;
}
