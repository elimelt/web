import { esc } from "../../../../../../lib/format.ts";
import { cases, REPAIRS, TOTAL, type Repair } from "./model.ts";

const COMMAND: Record<Repair, string> = { rollback: "ROLLBACK PREPARED 'move-7'", commit: "COMMIT PREPARED 'move-7'", recover: "recover()" };
/** Percent of the drawing per crate; one scale, wide enough for 112. */
const UNIT = 100 / 112;

const say = (total: number): string => (total === TOTAL ? "100 crates" : total < TOTAL ? `${total}: ${TOTAL - total} crates lost` : `${total}: ${total - TOTAL} counted twice`);

function bar(repair: Repair, [reno, elko]: [number, number]): string {
  const total = reno + elko;
  const over = Math.max(0, total - TOTAL);
  const short = Math.max(0, TOTAL - total);
  const piece = (cls: string, n: number, text = "") => (n ? `<i class="${cls}" style="width:${(n * UNIT).toFixed(3)}%">${text}</i>` : "");
  return `<div class="oc-after" data-repair="${repair}"><div class="oc-bar" aria-hidden="true">${piece("oc-reno", reno, `Reno ${reno}`)}${piece("oc-elko", elko - over, `Elko ${elko}`)}${piece("oc-over", over, `+${over}`)}${piece("oc-short", short, `−${short}`)}</div><span class="${total === TOTAL ? "oc-good" : "oc-bad"}"><span class="oc-sr">Reno ${reno}, Elko ${elko}. </span>${say(total)}</span></div>`;
}

export function render(): string {
  const plain = (code: string) => code.replace(/f"/, '"').replace("{t}", "move-7").replace("(t)", "('move-7')");
  return `<div class="oc-type" role="radiogroup" aria-label="What you do at Elko">${REPAIRS.map((r, i) => `<label><input type="radio" name="repair" value="${r}"${i ? "" : " checked"} disabled>${r === "recover" ? "wait for " : ""}<code>${esc(COMMAND[r])}</code></label>`).join("")}</div>
<p class="oc-head">Crates after your choice and a later <code>recover()</code>, by the last line the program ran. Elko can’t see which.</p>
<ol class="oc-cases">${cases.map((c) => `<li><code>${esc(plain(c.code))}</code>${REPAIRS.map((r) => bar(r, c.after[r])).join("")}</li>`).join("")}</ol>`;
}
