// Markup of the re-wrap figure. The build and the browser both draw with it.

import { COINS, WIDTHS, chance, fullBands, measured, pair, bandsOf, type PairId } from "./model.ts";

export const START = { width: 8, high: "1599" as PairId, low: "799" as PairId };

const BOX = 240; // every size of band fills the same square, so nothing below it moves
const GAP = 0.75; // between columns, in coins
const f = (x: number): string => String(Math.round(x * 10) / 10);
export const two = (J: number): string => J.toFixed(2);

/** The number of columns that lets the coins be largest: [columns, coins to a side of the box]. */
export function fit(r: number): [number, number] {
  const rows = Math.ceil(COINS / r);
  let best: [number, number] = [1, Infinity];
  for (let c = 1; c <= rows; c++) {
    const side = Math.max(c * r + (c - 1) * GAP, Math.ceil(rows / c));
    if (side < best[1]) best = [c, side];
  }
  return best;
}

/** 256 coins in bands of r, one band to a line, in as many columns as fit best. */
export function coinsSvg(id: PairId, r: number): string {
  const { coins } = pair(id);
  const full = new Set(fullBands(coins, r));
  const [columns, side] = fit(r);
  const tall = Math.ceil(COINS / r / columns);
  const U = BOX / side;
  let strips = "", heads = "", tails = "", lit = "", rest = "";
  for (let i = 0; i * r < COINS; i++) {
    const x = Math.floor(i / tall) * (r + GAP) * U;
    const y = (i % tall) * U;
    if (i < bandsOf(r)) strips += `<rect${full.has(i) ? ' class="rw-full"' : ""} x="${f(x)}" y="${f(y + 0.08 * U)}" width="${f(r * U)}" height="${f(0.84 * U)}" rx="${f(0.42 * U)}"/>`;
    for (let c = 0; c < r && i * r + c < COINS; c++) {
      const head = coins[i * r + c] === "1";
      const size = f(U * (!head ? 0.11 : full.has(i) ? 0.2 : 0.31));
      const wide = f(2 * Number(size));
      const dot = `M${f(x + (c + 0.5) * U - Number(size))} ${f(y + 0.5 * U)}a${size} ${size} 0 1 0 ${wide} 0a${size} ${size} 0 1 0 -${wide} 0`;
      if (i >= bandsOf(r)) rest += dot;
      else if (full.has(i)) lit += dot;
      else if (head) heads += dot;
      else tails += dot;
    }
  }
  return `<g class="rw-strips">${strips}</g><path class="rw-tails" d="${tails}"/><path class="rw-heads" d="${heads}"/><path class="rw-lit" d="${lit}"/><path class="rw-rest" d="${rest}"/>`;
}

export const heads = (id: PairId): number => pair(id).coins.replaceAll("0", "").length;

export function verdict(id: PairId, r: number): string {
  const n = fullBands(pair(id).coins, r).length;
  return n ? `Found, ${n} matching band${n > 1 ? "s" : ""}` : "Missed, no matching band";
}

const W = 320, H = 240, L = 36, B = 40, T = 12, R = 10;
const px = (J: number): string => f(L + J * (W - L - R));
const py = (p: number): string => f(H - B - p * (H - B - T));

export function curveSvg(low: PairId, r: number): string {
  const b = bandsOf(r);
  const line = Array.from({ length: 101 }, (_, i) => `${px(i / 100)} ${py(chance(i / 100, b, r))}`).join("L");
  const dots = measured(r).map(([J, p]) => `<circle class="rw-share" cx="${px(J)}" cy="${py(p)}" r="2.4"/>`).join("");
  const marks = [low, START.high]
    .map((id) => {
      const { J } = pair(id);
      const found = fullBands(pair(id).coins, r).length > 0;
      return `<path class="rw-drop" d="M${px(J)} ${py(0)}V${py(chance(J, b, r))}"/><circle class="rw-pair${found ? " rw-found" : ""}" cx="${px(J)}" cy="${py(chance(J, b, r))}" r="7"/>`;
    })
    .join("");
  const ys = [0, 0.5, 1].map((p) => `<path class="rw-grid" d="M${L} ${py(p)}H${W - R}"/><text x="${L - 6}" y="${Number(py(p)) + 4}" text-anchor="end">${p * 100}%</text>`).join("");
  const xs = [0, 0.2, 0.4, 0.6, 0.8, 1].map((J) => `<text x="${px(J)}" y="${H - B + 16}" text-anchor="middle">${J}</text>`).join("");
  return `${ys}${xs}<text x="${f((L + W - R) / 2)}" y="${H - 6}" text-anchor="middle">similarity J</text><path class="rw-line" d="M${line}"/>${marks}${dots}`;
}

export const curveLabel = (low: PairId, r: number): string =>
  `Probability of a matching band with ${bandsOf(r)} bands of ${r}: ${[low, START.high].map((id) => `${Math.round(100 * chance(pair(id).J, bandsOf(r), r))}% at similarity ${two(pair(id).J)}`).join(", ")}`;

export function render(): string {
  const { width: r, high, low } = START;
  const block = (id: PairId, name: string): string =>
    `<div class="rw-block"><p class="rw-head"><b>J = <output name="${name}-J">${two(pair(id).J)}</output></b>${name === "low" ? ` <button type="button" class="try" name="back" hidden disabled>back to ${two(pair(START.low).J)}</button>` : ""}</p>
<p class="rw-heads-count"><output name="${name}-heads">${heads(id)}</output> of ${COINS} hashes match</p>
<p class="rw-verdict" data-part="${name}-verdict">${verdict(id, r)}</p>
<svg viewBox="0 0 ${BOX} ${BOX}" data-part="${name}" role="img" aria-label="${verdict(id, r)}">${coinsSvg(id, r)}</svg></div>`;
  return `<label class="rw-width"><span>Hashes per band <output name="r">${r}</output></span><input type="range" name="width" min="1" max="${WIDTHS}" step="1" value="${r}" disabled><span class="rw-count"><output name="b">${bandsOf(r)}</output></span></label>
<div class="rw-blocks">${block(high, "high")}${block(low, "low")}
<div class="rw-curve"><p class="rw-head"><b>Probability of a matching band</b></p><svg viewBox="0 0 ${W} ${H}" data-part="curve" role="img" aria-label="${curveLabel(low, r)}">${curveSvg(low, r)}</svg>
<p class="rw-key">Line: the formula in the text. Small dots: the fraction found among 100 real pairs at each similarity. Rings: the two pairs shown, filled if found.</p></div></div>`;
}
