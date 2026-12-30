import { count } from "#lib/format.ts";
import { COUNTS, EARN, PEOPLE, attack, type Mode, type Result } from "./model.ts";

export const START: { index: number; mode: Mode } = { index: 4, mode: "each" };

export function words(r: Result, asked: number): { found: string; wrong: string; off: string } {
  const off = r.off < 10 ? r.off.toFixed(1) : `${Math.round(r.off)}`;
  return {
    found: `${r.found} of ${EARN}`,
    wrong: `${r.wrong} of ${PEOPLE - EARN}`,
    off: asked ? `Each answer is off by ${off} people on average.` : "No counts asked for.",
  };
}

export function render(): string {
  const asked = COUNTS[START.index];
  const r = attack(asked, START.mode);
  const w = words(r, asked);
  const dots = (from: number, to: number) => r.named.slice(from, to).map((yes) => `<i${yes ? ' class="is-named"' : ""}></i>`).join("");
  const radio = (mode: Mode, text: string) => `<label><input type="radio" name="mode" value="${mode}"${mode === START.mode ? " checked" : ""} disabled><span>${text}</span></label>`;
  return `<div class="oa-controls"><fieldset><legend>Noise</legend>${radio("each", "ε = 0.5 for each answer")}${radio("all", "ε = 1 for all together")}</fieldset>
<label class="oa-asked"><span>counts asked for</span><input type="range" name="asked" min="0" max="${COUNTS.length - 1}" step="1" value="${START.index}" aria-valuetext="${count(asked)}" disabled><output name="askedText">${count(asked)}</output></label></div>
<div class="oa-groups"><div class="oa-yes"><p>Named, of those who earn over 100,000: <output name="found">${w.found}</output></p><div class="oa-dots" data-part="yes">${dots(0, EARN)}</div></div>
<div class="oa-no"><p>Named, of those who don't: <output name="wrong">${w.wrong}</output></p><div class="oa-dots" data-part="no">${dots(EARN, PEOPLE)}</div></div></div>
<p class="oa-off"><output name="off">${w.off}</output> A simulated office. The attacker names everyone whose estimate is above one half (filled).</p>`;
}
