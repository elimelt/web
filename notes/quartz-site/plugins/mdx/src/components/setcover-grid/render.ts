// The set cover grid at build time: rows are sets, columns are elements, and
// a filled cell puts the element in the set. Greedy's picks are numbered on
// the rows, the cells each pick covered first are shaded, the price greedy
// charged each element sits under its column, and the rows of an exact
// optimum are outlined. The browser redraws the same table after each edit.

import { esc } from "../../shared/format";
import { charge, decode, encode, harmonic, MAX_ELEMENTS, MAX_SETS, popcount, solve, twoRows, type Instance, type Solved } from "./model";

export interface Props {
  instance?: string;
}

const two = (x: number) => x.toFixed(2);
const setName = (i: number) => `S${i + 1}`;
const names = (ids: number[]) => ids.map(setName).join(", ");

function frac(p: number): string {
  if (!p) return `<span class="scg-frac scg-none">–</span>`;
  const f = Math.round(1 / p);
  return f === 1 ? `<span class="scg-frac">1</span>` : `<span class="scg-frac"><span>1</span><span class="scg-den">${f}</span></span>`;
}

export function table(inst: Instance, s: Solved, focus: [number, number], live: boolean): string {
  const order = new Map(s.picks.map((p, k) => [p.set, k]));
  const firstBy = new Array(inst.n).fill(-1);
  s.picks.forEach((p) => {
    for (let j = 0; j < inst.n; j++) if ((p.covered >> j) & 1) firstBy[j] = p.set;
  });
  const opt = new Set(s.opt);
  const dis = live ? "" : " disabled";
  const head =
    `<tr><th scope="col" class="scg-corner">set</th>` +
    Array.from({ length: inst.n }, (_, j) => `<th scope="col" class="scg-el${s.missing.includes(j) ? " scg-miss" : ""}">${j + 1}</th>`).join("") +
    `<th class="scg-colbtn"><span class="scg-pm"><button type="button" name="add-el" aria-label="Add an element"${dis || (inst.n >= MAX_ELEMENTS ? " disabled" : "")}>+</button><button type="button" name="del-el" aria-label="Remove the last element"${dis || (inst.n <= 1 ? " disabled" : "")}>−</button></span></th>` +
    `<th scope="col" class="scg-num scg-size">|S|</th><th scope="col" class="scg-num scg-charge">charge</th></tr>`;
  const rows = inst.sets
    .map((set, i) => {
      const k = order.get(i);
      const badge = k === undefined ? "" : `<span class="scg-badge" title="greedy's pick ${k + 1}">${k + 1}</span>`;
      const cells = Array.from({ length: inst.n }, (_, j) => {
        const on = ((set >> j) & 1) === 1;
        const cls = ["scg-cell", on ? "scg-in" : "", on && firstBy[j] === i ? "scg-first" : ""].filter(Boolean).join(" ");
        const tab = live && focus[0] === i && focus[1] === j ? "0" : "-1";
        return `<td class="scg-td"><button type="button" class="${cls}" data-i="${i}" data-j="${j}" tabindex="${tab}" aria-pressed="${on}" aria-label="Element ${j + 1} in ${setName(i)}"${dis}></button></td>`;
      }).join("");
      const size = popcount(set);
      const c = charge(inst, s.price, i);
      return `<tr class="${opt.has(i) ? "scg-opt" : ""}"><th scope="row" class="scg-name">${badge}${setName(i)}</th>${cells}<td class="scg-gap"></td><td class="scg-num scg-size">${size}</td><td class="scg-num scg-charge">${size ? two(c) : "–"}</td></tr>`;
    })
    .join("");
  const setBtns =
    `<tr class="scg-addrow"><th><span class="scg-pm"><button type="button" name="add-set" aria-label="Add a set"${dis || (inst.sets.length >= MAX_SETS ? " disabled" : "")}>+</button><button type="button" name="del-set" aria-label="Remove the last set"${dis || (inst.sets.length <= 1 ? " disabled" : "")}>−</button></span></th>` +
    `<td colspan="${inst.n + 3}"></td></tr>`;
  const priceRow =
    `<tr class="scg-prices"><th scope="row">price</th>` +
    s.price.map((p) => `<td>${frac(p)}</td>`).join("") +
    `<td class="scg-gap"></td><td class="scg-size"></td><td class="scg-sum">Σ = ${two(s.price.reduce((a, b) => a + b, 0))}</td></tr>`;
  return `<table class="scg-table" role="grid" aria-label="Sets by elements"><thead>${head}</thead><tbody>${rows}${setBtns}${priceRow}</tbody></table>`;
}

export function summary(inst: Instance, s: Solved): string {
  const g = s.picks.map((p) => p.set);
  const lines = [
    `<p><span class="scg-key scg-key-g"></span><b>Greedy</b>: ${g.length} set${g.length === 1 ? "" : "s"}${g.length ? ` (${names(g)}, in pick order)` : ""}.</p>`,
    `<p><span class="scg-key scg-key-o"></span><b>Optimum</b>: ${s.opt.length} set${s.opt.length === 1 ? "" : "s"}${s.opt.length ? ` (${names(s.opt)})` : ""}. Bound H<sub>${s.d}</sub> × ${s.opt.length} = ${two(harmonic(s.d))} × ${s.opt.length} = ${two(s.bound)}.</p>`,
  ];
  const total = s.price.reduce((a, b) => a + b, 0);
  const charges = s.opt
    .map((i) => {
      const size = popcount(inst.sets[i]);
      return `${setName(i)} ${two(charge(inst, s.price, i))} ≤ H<sub>${size}</sub> = ${two(harmonic(size))}`;
    })
    .join("; ");
  lines.push(`<p>Prices sum to ${two(total)}, greedy's count.${charges ? ` Charge on each optimal set: ${charges}.` : ""}</p>`);
  if (s.missing.length) lines.push(`<p class="scg-warn">No set contains element${s.missing.length > 1 ? "s" : ""} ${s.missing.map((j) => j + 1).join(", ")}; the cover is of the rest.</p>`);
  return lines.join("");
}

export const initial = (props: Props): Instance => decode(props.instance) ?? twoRows(3);

export function render(props: Props = {}): string {
  const inst = initial(props);
  const s = solve(inst);
  return (
    `<figure class="scg" data-instance="${esc(encode(inst))}">` +
    `<div class="scg-wrap" data-part="table">${table(inst, s, [0, 0], false)}</div>` +
    `<div class="scg-summary" data-part="summary" aria-live="polite">${summary(inst, s)}</div>` +
    `<div class="scg-buttons"><button type="button" name="clear" disabled>Empty every set</button><button type="button" name="example" disabled>Two-row example</button></div>` +
    `<figcaption>Click a cell, or move with the arrow keys and press Space, to put that element in that set or take it out; + and − add or remove a set or an element. Greedy takes the set covering the most uncovered elements, ties going to the upper row; its picks are numbered, the cells each pick covered first are shaded, and each column's price is 1/f for the pick that covered it. An exact optimum, found by trying every subset of sets, is outlined.</figcaption>` +
    `</figure>`
  );
}
