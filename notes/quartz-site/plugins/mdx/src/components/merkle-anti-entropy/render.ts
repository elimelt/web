// Markup for the Merkle anti-entropy figure: replica A's tree hanging down to
// its keys, replica B's keys and tree mirrored below, and the comparison's
// cost. The build renders the starting replicas; the client redraws from the
// same functions as the reader edits values.

import { esc } from "../../shared/format";
import { compare, comparedInRange, depthOf, hex, initialValues, KEYS, LEVELS, N, tree, type Comparison } from "./model";

export interface State {
  a: number[];
  b: number[];
}

const W = 640;
const GAP = 30;
const PAD = 13;
const TH = PAD * 2 + GAP * (LEVELS - 1);
const xOf = (i: number): number => {
  const d = depthOf(i);
  const span = N / 2 ** d;
  const first = (i - 2 ** d) * span;
  return ((first + span / 2) * W) / N;
};
const fmt = (n: number) => n.toLocaleString("en-US");

export function treeSvg(values: number[], cmp: Comparison, side: "a" | "b"): string {
  const t = tree(values);
  const compared = new Set(cmp.compared);
  const differing = new Set(cmp.differing);
  const yOf = (i: number) => (side === "a" ? PAD + depthOf(i) * GAP : TH - PAD - depthOf(i) * GAP);
  const parts: string[] = [];
  for (let i = 2; i < 2 * N; i++) {
    const p = i >> 1;
    const on = compared.has(i);
    parts.push(`<line class="merkle-anti-entropy-edge${on ? " merkle-anti-entropy-on" : ""}" x1="${xOf(p)}" y1="${yOf(p)}" x2="${xOf(i)}" y2="${yOf(i)}"/>`);
  }
  for (let i = 1; i < 2 * N; i++) {
    const d = depthOf(i);
    const st = differing.has(i) ? "diff" : compared.has(i) ? "same" : "skip";
    const w = d === LEVELS - 1 ? 34 : 40;
    const label = `${i >= N ? `Leaf for key ${KEYS[i - N]}` : `Node at depth ${d}`}, hash ${hex(t[i])}: ${st === "diff" ? "differs from the other replica" : st === "same" ? "matches, so the descent stops" : "not compared"}`;
    parts.push(
      `<g class="merkle-anti-entropy-node merkle-anti-entropy-d${d}" data-st="${st}"><title>${esc(label)}</title><rect x="${xOf(i) - w / 2}" y="${yOf(i) - 9}" width="${w}" height="18" rx="3"/>${d <= 2 ? `<rect class="merkle-anti-entropy-wide" x="${xOf(i) - 34}" y="${yOf(i) - 13}" width="68" height="26" rx="4"/>` : ""}<text x="${xOf(i)}" y="${yOf(i) + 4}">${hex(t[i]).slice(0, 4)}</text></g>`,
    );
  }
  return `<svg class="merkle-anti-entropy-svg" viewBox="-4 0 ${W + 8} ${TH}" role="img" aria-label="${esc(`Merkle tree of replica ${side.toUpperCase()}; root hash ${hex(t[1])}`)}">${parts.join("")}</svg>`;
}

export function keys(state: State, cmp: Comparison, side: "a" | "b", disabled: boolean): string {
  const values = state[side];
  const diff = new Set(cmp.keys);
  return KEYS.map((k, i) => {
    const label = `Key ${k} on replica ${side.toUpperCase()}, value ${values[i]}${diff.has(i) ? ", out of sync" : ""}. Press to write a new value.`;
    return `<button type="button" class="merkle-anti-entropy-key" data-side="${side}" data-key="${i}"${diff.has(i) ? ` data-diff=""` : ""} aria-label="${esc(label)}"${disabled ? " disabled" : ""}><span>${k}</span>${values[i]}</button>`;
  }).join("");
}

export function readout(cmp: Comparison): string {
  const d = cmp.keys.length;
  const which = cmp.keys.map((k) => KEYS[k]).join(", ");
  const head = d
    ? `<strong>${cmp.compared.length} hashes</strong> compared to find ${d} key${d > 1 ? "s" : ""} out of sync (${which}). Sending the key list instead would move all ${N} keys.`
    : `<strong>1 hash</strong> compared: the roots match, so the replicas hold the same ${N} keys.`;
  const scale = d
    ? `The same ${d} key${d > 1 ? "s" : ""} out of sync in a range of ${fmt(1024)} keys: ${fmt(comparedInRange(cmp.keys, 10))} hashes; of ${fmt(2 ** 20)} keys: ${fmt(comparedInRange(cmp.keys, 20))} hashes.`
    : `In a range of any size, matching roots end the comparison after one hash.`;
  return `<p>${head}</p><p class="merkle-anti-entropy-scale">${scale}</p>`;
}

export function initialState(): State {
  return initialValues();
}

export function render(_props: Record<string, unknown> = {}): string {
  const state = initialState();
  const cmp = compare(state.a, state.b);
  return [
    `<figure class="merkle-anti-entropy">`,
    `<div class="merkle-anti-entropy-tag">Replica A</div>`,
    `<div data-part="treeA">${treeSvg(state.a, cmp, "a")}</div>`,
    `<div class="merkle-anti-entropy-keys" data-part="keysA" role="group" aria-label="Replica A's keys">${keys(state, cmp, "a", true)}</div>`,
    `<div class="merkle-anti-entropy-keys" data-part="keysB" role="group" aria-label="Replica B's keys">${keys(state, cmp, "b", true)}</div>`,
    `<div data-part="treeB">${treeSvg(state.b, cmp, "b")}</div>`,
    `<div class="merkle-anti-entropy-tag">Replica B</div>`,
    `<div class="merkle-anti-entropy-foot"><div class="merkle-anti-entropy-read" data-part="readout" aria-live="polite">${readout(cmp)}</div><button type="button" name="repair" disabled>Copy A's values to B</button></div>`,
    `<figcaption>Two replicas of a 16-key range. Press a key on either replica to write a new value. Red nodes hold hashes that differ between the replicas, green nodes were compared and matched, and grey nodes were never compared. Hashes are 32-bit FNV-1a; four of their eight hex digits are shown.</figcaption>`,
    `</figure>`,
  ].join("");
}
