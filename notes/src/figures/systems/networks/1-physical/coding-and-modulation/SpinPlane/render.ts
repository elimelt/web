// Markup: received symbols as dots on the plane, the decision lines between
// the points that could have been sent, and the count of misreads.

import { N, NAMES, SIZES, chance, draws, half, receive, side, type Size } from "./model.ts";

/** Half the width of the drawing, in units where the mean power is 1. */
const REACH = 1.75;
const PX = 200;
const px = (v: number): number => Math.round((v / REACH) * PX);
/** A symbol thrown outside the drawing is put on its edge, so that all of them show. */
const inside = (v: number): number => Math.max(3 - PX, Math.min(PX - 3, px(v)));

export interface State { m: Size; snr: number; turn: number }
export const START: State = { m: 16, snr: 16, turn: 0 };

const ds = draws();

export function plane({ m, snr, turn }: State): string {
  const dots = { right: "", wrong: "" };
  for (const p of receive(m, snr, turn, ds)) {
    const [x, y] = [inside(p.x), inside(-p.y)];
    // A misread is a diamond, so its colour isn't the only sign.
    if (p.wrong) dots.wrong += `M${x} ${y - 3}l3 3-3 3-3-3z`;
    else dots.right += `M${x - 1} ${y - 1}h2v2h-2z`;
  }
  const at = Array.from({ length: side(m) - 1 }, (_, k) => px((2 * k - side(m) + 2) * half(m)));
  const lines = at.map((v) => `M${v} ${-PX}V${PX}${m === 2 ? "" : `M${-PX} ${v}H${PX}`}`).join("");
  return `<path class="sp-lines" d="${lines}"/><path class="sp-right" d="${dots.right}"/><path class="sp-wrong" d="${dots.wrong}"/>`;
}

const count = (n: number): string => n.toLocaleString("en-US");

export function misread({ m, snr, turn }: State): string {
  const wrong = receive(m, snr, turn, ds).filter((p) => p.wrong).length;
  const want = chance(m, snr) * N;
  const mean = want < 0.1 ? "none" : want < 10 ? want.toFixed(1) : count(Math.round(want));
  const says = `Expected on average${turn ? " without drift" : ""}: ${mean}.`;
  return `<b>${count(wrong)}</b> of ${count(N)} symbols misread. <span>${says}</span>`;
}

export const bitsText = (m: Size): string => `${Math.log2(m)} ${m === 2 ? "bit" : "bits"} in each symbol`;
export const snrText = (snr: number): string => `${snr} dB`;
export const turnText = (turn: number): string => (turn ? `${turn}° by the last symbol` : "none");

export function render(): string {
  const s = START;
  const sizes = SIZES.map((m) => `<label><input type="radio" name="size" value="${m}"${m === s.m ? " checked" : ""} disabled><span>${NAMES[m]}</span></label>`).join("");
  return `<svg viewBox="${-PX} ${-PX} ${2 * PX} ${2 * PX}" data-part="plane" role="img" aria-label="Received symbols, misread ones marked">${plane(s)}</svg>
<div class="sp-side">
<fieldset><legend>Points to choose from</legend><div class="sp-sizes">${sizes}</div><p data-part="bits">${bitsText(s.m)}</p></fieldset>
<label class="sp-range"><span>Signal over noise <output data-part="snrtext">${snrText(s.snr)}</output></span><input type="range" name="snr" min="4" max="32" step="1" value="${s.snr}" disabled></label>
<label class="sp-range"><span>Carrier drift <output data-part="turntext">${turnText(s.turn)}</output></span><input type="range" name="turn" min="0" max="360" step="2" value="${s.turn}" disabled></label>
<p class="sp-count" data-part="count">${misread(s)}</p>
</div>`;
}
