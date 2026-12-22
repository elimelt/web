// Markup for the RNN sensitivity figure: the typed text as a tape of
// characters, each with two heat marks (vanilla RNN and LSTM) for how much
// the loss at the chosen endpoint depends on the state after that character,
// a chart of the same values against distance, and each model's prediction.
// The build renders the opening text from initial.json, which
// export_figure.py computed in NumPy from the same weights; the client
// recomputes everything in the browser once the weights arrive.

import initial from "../../../../../../content/ml/deep-learning/recurrent-neural-networks-experiments/figure/initial.json";
import { esc } from "../../shared/format";

export const WEIGHTS_SRC = "/ml/deep-learning/recurrent-neural-networks-experiments/figure/weights.bin.gz";
export const MAX_CHARS = 120;
/** Heat marks fade to nothing at this ratio. */
export const FLOOR_DECADES = 6;

export interface ModelView {
  ratio: number[];
  /** Top three next characters and their probabilities. */
  top: Array<[string, number]>;
  /** The character whose loss is backpropagated. */
  target: string;
  /** True when the target is the typed next character, false when it is the model's top prediction. */
  typed: boolean;
}

export interface View {
  text: string;
  end: number;
  vanilla: ModelView;
  lstm: ModelView;
  dropped: number;
}

export function initialView(): View {
  const mv = (arch: "vanilla" | "lstm"): ModelView => {
    const m = initial.models[arch];
    return { ratio: m.sens, top: m.top as Array<[string, number]>, target: m.top[0][0] as string, typed: false };
  };
  return { text: initial.text, end: initial.end, vanilla: mv("vanilla"), lstm: mv("lstm"), dropped: 0 };
}

const heat = (r: number): number => Math.max(0, Math.min(1, 1 + Math.log10(Math.max(r, 1e-300)) / FLOOR_DECADES));

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const pow10 = (e: number): string => `10${String(e).replace(/./g, (c) => SUP[c] ?? c)}`;

export function sci(v: number): string {
  if (v >= 0.01) return v.toFixed(v >= 0.1 ? 2 : 3);
  const e = Math.floor(Math.log10(v));
  return `${(v / 10 ** e).toFixed(1)} × ${pow10(e)}`;
}

/** How a character reads on the tape and to a screen reader. */
export function glyph(ch: string): { show: string; say: string } {
  if (ch === " ") return { show: "␣", say: "space" };
  if (ch === "\n") return { show: "↵", say: "newline" };
  return { show: esc(ch), say: `“${esc(ch)}”` };
}

export function tape(v: View): string {
  const cells: string[] = [];
  for (let i = 0; i < v.text.length; i++) {
    const after = i <= v.end;
    const rv = after ? v.vanilla.ratio[i] : null;
    const rl = after ? v.lstm.ratio[i] : null;
    const g = glyph(v.text[i]);
    const isEnd = i === v.end;
    const label =
      `${g.say}, character ${i + 1}` +
      (isEnd ? ", the endpoint" : rv === null ? ", after the endpoint" : `, ${v.end - i} back: vanilla ${sci(rv)}, LSTM ${sci(rl!)}`) +
      (isEnd ? "" : ". Press Enter to make it the endpoint.");
    cells.push(
      `<button type="button" class="rnn-sensitivity-cell${isEnd ? " rnn-sensitivity-end" : ""}${after ? "" : " rnn-sensitivity-after"}" data-i="${i}" tabindex="${isEnd ? 0 : -1}" aria-pressed="${isEnd}" aria-label="${label}" disabled>` +
        `<span class="rnn-sensitivity-char">${g.show}</span>` +
        `<span class="rnn-sensitivity-mark rnn-sensitivity-mark-v" style="--h:${rv === null ? 0 : heat(rv).toFixed(3)}"></span>` +
        `<span class="rnn-sensitivity-mark rnn-sensitivity-mark-l" style="--h:${rl === null ? 0 : heat(rl).toFixed(3)}"></span>` +
        `</button>`,
    );
  }
  return cells.join("");
}

type Key = "wide" | "narrow";
const CHARTS: Array<{ key: Key; w: number; h: number; m: { left: number; right: number; top: number; bottom: number } }> = [
  { key: "wide", w: 640, h: 170, m: { left: 46, right: 12, top: 10, bottom: 30 } },
  { key: "narrow", w: 360, h: 170, m: { left: 40, right: 8, top: 10, bottom: 30 } },
];
const DECADES = 10;

export function chart(v: View): string {
  return CHARTS.map((g) => {
    const out: string[] = [];
    const kMax = Math.max(10, v.end);
    const x = (k: number) => g.m.left + (k / kMax) * (g.w - g.m.left - g.m.right);
    const y = (r: number) => {
      const l = Math.max(-DECADES, Math.min(0, Math.log10(Math.max(r, 1e-300))));
      return g.m.top + (-l / DECADES) * (g.h - g.m.top - g.m.bottom);
    };
    for (let e = 0; e >= -DECADES; e -= 2) {
      out.push(`<line class="rnn-sensitivity-grid" x1="${g.m.left}" x2="${g.w - g.m.right}" y1="${y(10 ** e)}" y2="${y(10 ** e)}"/>`);
      out.push(`<text class="rnn-sensitivity-tick" x="${g.m.left - 4}" y="${y(10 ** e) + 3.5}" text-anchor="end">${e === 0 ? "1" : pow10(e)}</text>`);
    }
    const step = kMax > 80 ? 20 : kMax > 30 ? 10 : 5;
    for (let k = 0; k <= kMax; k += step) out.push(`<text class="rnn-sensitivity-tick" x="${x(k)}" y="${g.h - g.m.bottom + 13}" text-anchor="middle">${k}</text>`);
    out.push(`<text class="rnn-sensitivity-tick" x="${g.w - g.m.right}" y="${g.h - 3}" text-anchor="end">characters back from the endpoint</text>`);
    for (const [arch, mv] of [["v", v.vanilla], ["l", v.lstm]] as const) {
      const d = Array.from({ length: v.end + 1 }, (_, k) => `${k ? "L" : "M"}${x(k).toFixed(1)} ${y(mv.ratio[v.end - k]).toFixed(1)}`).join("");
      out.push(`<path class="rnn-sensitivity-line rnn-sensitivity-line-${arch}" d="${d}"/>`);
    }
    return `<svg class="rnn-sensitivity-chart rnn-sensitivity-svg-${g.key}" viewBox="0 0 ${g.w} ${g.h}" role="img" aria-label="Gradient norm relative to the endpoint against distance back, for the vanilla RNN and the LSTM, on a log scale.">${out.join("")}</svg>`;
  }).join("");
}

function below(mv: ModelView, end: number, level: number): number | null {
  for (let k = 0; k <= end; k++) if (mv.ratio[end - k] < level) return k;
  return null;
}

export function readout(v: View): string {
  const row = (name: string, cls: string, mv: ModelView) => {
    const p = mv.top.map(([c, q]) => `${glyph(c).show} ${(q * 100).toFixed(q >= 0.1 ? 0 : 1)}%`).join(", ");
    const b2 = below(mv, v.end, 1e-2);
    const b4 = below(mv, v.end, 1e-4);
    const reach = (k: number | null, lvl: string) => (k === null ? `stays above ${lvl}` : `below ${lvl} at ${k} back`);
    return `<tr class="${cls}"><th scope="row">${name}</th><td>${p}</td><td>${reach(b2, "10⁻²")}; ${reach(b4, "10⁻⁴")}</td></tr>`;
  };
  const tg = v.vanilla.typed
    ? `the loss on the typed next character, ${glyph(v.vanilla.target).say}`
    : `the loss on each model's top prediction (the text ends at the endpoint)`;
  return [
    `<table class="rnn-sensitivity-table"><thead><tr><th scope="col">after the endpoint</th><th scope="col">next character</th><th scope="col">sensitivity falls</th></tr></thead><tbody>`,
    row("vanilla RNN", "rnn-sensitivity-row-v", v.vanilla),
    row("LSTM", "rnn-sensitivity-row-l", v.lstm),
    `</tbody></table>`,
    `<p class="rnn-sensitivity-target">Backpropagated from ${tg}.${v.dropped ? ` ${v.dropped} character${v.dropped === 1 ? "" : "s"} outside the training text's 65 symbols were dropped.` : ""}</p>`,
  ].join("");
}

export function render(): string {
  const v = initialView();
  return [
    `<figure class="rnn-sensitivity" data-src="${WEIGHTS_SRC}">`,
    `<label class="rnn-sensitivity-input"><span>Input text</span><input type="text" name="text" value="${esc(v.text)}" maxlength="${MAX_CHARS}" spellcheck="false" autocomplete="off" disabled></label>`,
    `<div class="rnn-sensitivity-legend"><span class="rnn-sensitivity-key rnn-sensitivity-key-v">vanilla RNN</span><span class="rnn-sensitivity-key rnn-sensitivity-key-l">LSTM</span><span class="rnn-sensitivity-scale">mark: 1 (full) to ${pow10(-FLOOR_DECADES)} (none)</span></div>`,
    `<div class="rnn-sensitivity-tape" data-part="tape" role="group" aria-label="The text; each character's marks show the gradient at the endpoint with respect to the state after it, relative to the endpoint's own.">${tape(v)}</div>`,
    `<p class="rnn-sensitivity-status" data-part="status" aria-live="polite">Click a character to move the endpoint.</p>`,
    `<div data-part="chart">${chart(v)}</div>`,
    `<div class="rnn-sensitivity-readout" data-part="readout" aria-live="polite">${readout(v)}</div>`,
    `<figcaption>The seed-0 vanilla RNN (256 units) and LSTM (128 units) from the training runs in the note, exported at float16 and run in the browser from a zero state at the first character. Each mark is ‖∂L/∂s<sub>t</sub>‖ / ‖∂L/∂s<sub>end</sub>‖, the quantity the table's reach column reports at 50 steps: L is the cross-entropy at the endpoint, s<sub>t</sub> the state after character t, and for the LSTM s<sub>t</sub> = (h<sub>t</sub>, c<sub>t</sub>).</figcaption>`,
    `</figure>`,
  ].join("");
}
