import { esc } from "#lib/format.ts";
import { heads, track } from "../lanes.ts";
import { EXITS } from "./model.ts";

export function render(): string {
  const rows = EXITS.map((e) => `<li class="cn-row"><code class="ln-h0">${esc(e.text)}</code>${track(e.from, 2, e.then, "ln-kvm")}<span class="cn-why">${esc(e.why)}</span></li>`).join("");
  return `<div class="cn-top"><span class="cn-left">leaves at</span>${heads(["inner guest", "inner KVM", "outer KVM"])}</div><ol class="cn-rows">${rows}</ol>`;
}
