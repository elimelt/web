// Markup for the CSLS hubs figure, shared by the build (render.ts) and the
// browser (client.ts): the two neighbour columns with links between them, the
// k-occurrence histogram with the largest hubs, and the readout of which
// lists the chosen note enters.

import { esc } from "../../shared/format";
import { hubs, invaded, K, type Analysis, type Corpus } from "./model";

export const DEFAULT_ID = "algorithms/optimization/linear-programming";
export const HUBS = 6;

const short = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

export function options(c: Corpus, q: number): string {
  const order = c.titles.map((_, i) => i).sort((a, b) => c.titles[a].localeCompare(c.titles[b]) || a - b);
  return order.map((i) => `<option value="${i}"${i === q ? " selected" : ""}>${esc(short(c.titles[i], 70))}</option>`).join("");
}

function column(c: Corpus, a: Analysis, q: number, which: "cos" | "csls", other: number[]): string {
  const list = which === "cos" ? a.listsCos[q] : a.listsCsls[q];
  const M = which === "cos" ? c.cos : a.csls;
  const N = which === "cos" ? a.nCos : a.nCsls;
  const both = new Set(other);
  return list
    .map((j, rank) => {
      const s = M[q * c.n + j];
      return (
        `<li><button type="button" class="csls-hubs-row${both.has(j) ? "" : " csls-hubs-only"}" name="q" value="${j}" title="${esc(c.titles[j])}: ${c.ids[j]}" disabled>` +
        `<span class="csls-hubs-rank">${rank + 1}</span><span class="csls-hubs-name">${esc(c.titles[j])}</span>` +
        `<span class="csls-hubs-score">${s.toFixed(3)}</span><span class="csls-hubs-n" aria-label="in ${N[j]} top-10 lists">${N[j]}</span></button></li>`
      );
    })
    .join("");
}

export function columns(c: Corpus, a: Analysis, q: number): string {
  const L = a.listsCos[q];
  const R = a.listsCsls[q];
  const lines = L.map((j, i) => {
    const k = R.indexOf(j);
    return k < 0 ? "" : `<line x1="0" y1="${i + 0.5}" x2="40" y2="${k + 0.5}" vector-effect="non-scaling-stroke"/>`;
  }).join("");
  return (
    `<div class="csls-hubs-cols">` +
    `<p class="csls-hubs-head csls-hubs-hcos">Raw cosine</p><span></span><p class="csls-hubs-head csls-hubs-hcsls">CSLS</p>` +
    `<ol class="csls-hubs-list">${column(c, a, q, "cos", R)}</ol>` +
    `<svg class="csls-hubs-links" viewBox="0 0 40 ${K}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>` +
    `<ol class="csls-hubs-list">${column(c, a, q, "csls", L)}</ol>` +
    `</div>`
  );
}

// ---- The k-occurrence histogram, with the largest hubs above it.

const BIN = 5;

/** The histogram at a given width: 640 on the page, 360 on a phone, so its text stays legible. */
export function histogram(c: Corpus, a: Analysis, q: number, w = 640): string {
  const H = { left: 40, right: 24, strip: 15 * HUBS + 8, plot: w < 500 ? 130 : 120, bottom: 36 };
  const max = Math.max(...a.nCos, ...a.nCsls);
  const bins = Math.ceil((max + 1) / BIN);
  const xOf = (v: number) => H.left + (v / (bins * BIN)) * (w - H.left - H.right);
  const top = H.strip;
  const base = top + H.plot;
  const ymax = Math.log10(1 + c.n);
  const yOf = (count: number) => base - (Math.log10(1 + count) / ymax) * (H.plot - 6);
  const count = (N: number[]) => {
    const h = new Array<number>(bins).fill(0);
    for (const v of N) h[Math.floor(v / BIN)]++;
    return h;
  };
  const hc = count(a.nCos);
  const hk = count(a.nCsls);
  const bw = (xOf(BIN) - xOf(0)) / 2 - 0.5;
  const parts: string[] = [];
  for (const v of [1, 10, 100]) {
    if (v > c.n) continue;
    parts.push(
      `<line class="csls-hubs-grid" x1="${H.left}" x2="${w - H.right}" y1="${yOf(v).toFixed(1)}" y2="${yOf(v).toFixed(1)}"/>`,
      `<text class="csls-hubs-tick" x="${H.left - 5}" y="${(yOf(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`,
    );
  }
  for (let b = 0; b < bins; b++) {
    const x = xOf(b * BIN);
    const range = `${b * BIN}–${b * BIN + BIN - 1}`;
    if (hc[b]) parts.push(`<rect class="csls-hubs-bcos" x="${(x + 0.5).toFixed(1)}" y="${yOf(hc[b]).toFixed(1)}" width="${bw.toFixed(1)}" height="${(base - yOf(hc[b])).toFixed(1)}"><title>${hc[b]} notes with N₁₀ ${range} under raw cosine</title></rect>`);
    if (hk[b]) parts.push(`<rect class="csls-hubs-bcsls" x="${(x + 0.5 + bw).toFixed(1)}" y="${yOf(hk[b]).toFixed(1)}" width="${bw.toFixed(1)}" height="${(base - yOf(hk[b])).toFixed(1)}"><title>${hk[b]} notes with N₁₀ ${range} under CSLS</title></rect>`);
  }
  for (let v = 0; v <= bins * BIN; v += w < 500 ? 40 : 20)
    parts.push(`<text class="csls-hubs-tick" x="${xOf(v).toFixed(1)}" y="${base + 15}" text-anchor="middle">${v}</text>`);
  parts.push(
    `<line class="csls-hubs-axis" x1="${H.left}" x2="${w - H.right}" y1="${base}" y2="${base}"/>`,
    `<text class="csls-hubs-label" x="${(H.left + w - H.right) / 2}" y="${base + 31}" text-anchor="middle">N₁₀ (lists a note appears in)</text>`,
    `<text class="csls-hubs-label" x="11" y="${top + H.plot / 2}" text-anchor="middle" transform="rotate(-90 11 ${top + H.plot / 2})">notes (log)</text>`,
  );
  for (const [cls, v] of [
    ["csls-hubs-qcos", a.nCos[q]],
    ["csls-hubs-qcsls", a.nCsls[q]],
  ] as const)
    parts.push(`<line class="csls-hubs-qline ${cls}" x1="${xOf(v + 0.5).toFixed(1)}" x2="${xOf(v + 0.5).toFixed(1)}" y1="2" y2="${base}"/>`);
  // The largest hubs under raw cosine: an arrow from each one's N10 under raw
  // cosine to its N10 under CSLS, numbered as in the list beneath.
  hubs(a.nCos, HUBS).forEach((j, k) => {
    const y = 9 + k * 15;
    const x1 = xOf(a.nCos[j] + 0.5);
    const x2 = xOf(a.nCsls[j] + 0.5);
    parts.push(
      `<g class="csls-hubs-mark${j === q ? " csls-hubs-on" : ""}">` +
        `<line class="csls-hubs-arrow" x1="${x1.toFixed(1)}" y1="${y}" x2="${(x2 + 5).toFixed(1)}" y2="${y}"/>` +
        `<circle class="csls-hubs-dcos" cx="${x1.toFixed(1)}" cy="${y}" r="4.5"/><circle class="csls-hubs-dcsls" cx="${x2.toFixed(1)}" cy="${y}" r="4.5"/>` +
        `<text class="csls-hubs-num" x="${(x1 + 9).toFixed(1)}" y="${y + 4}">${k + 1}</text></g>`,
    );
  });
  const h = base + H.bottom;
  return `<svg class="csls-hubs-hist ${w < 500 ? "csls-hubs-phone" : "csls-hubs-desk"}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Histogram of N10 under raw cosine and under CSLS, with arrows for the six largest hubs">${parts.join("")}</svg>`;
}

export function hubList(c: Corpus, a: Analysis, q: number): string {
  return (
    `<ol class="csls-hubs-hubs" aria-label="Largest hubs under raw cosine">` +
    hubs(a.nCos, HUBS)
      .map(
        (j, k) =>
          `<li><button type="button" name="q" value="${j}" class="csls-hubs-hub${j === q ? " csls-hubs-on" : ""}" aria-pressed="${j === q}" disabled>` +
          `<span class="csls-hubs-rank">${k + 1}</span><span class="csls-hubs-name">${esc(c.titles[j])}</span>` +
          `<span class="csls-hubs-move"><span class="csls-hubs-tcos">${a.nCos[j]}</span> → <span class="csls-hubs-tcsls">${a.nCsls[j]}</span></span></button></li>`,
      )
      .join("") +
    `</ol>`
  );
}

export function readout(c: Corpus, a: Analysis, q: number): string {
  const inCos = invaded(a.listsCos, q);
  const inCsls = new Set(invaded(a.listsCsls, q));
  const left = inCos.filter((i) => !inCsls.has(i));
  const names = left.slice(0, 6).map((i) => `<i>${esc(short(c.titles[i], 40))}</i>`);
  const more = left.length > 6 ? `, and ${left.length - 6} more` : "";
  return (
    `<p><b>${esc(c.titles[q])}</b> is among the ten nearest notes of <b class="csls-hubs-tcos">${inCos.length}</b> notes under raw cosine and <b class="csls-hubs-tcsls">${inCsls.size}</b> under CSLS; its local density r is ${a.r[q].toFixed(3)}.</p>` +
    (left.length ? `<p class="csls-hubs-left">Lists it leaves under CSLS: ${names.join(", ")}${more}.</p>` : `<p class="csls-hubs-left">It leaves no list under CSLS.</p>`)
  );
}

export function figureBody(c: Corpus, a: Analysis, q: number): { cols: string; hist: string; read: string } {
  return {
    cols: columns(c, a, q),
    hist: histogram(c, a, q, 640) + histogram(c, a, q, 360) + hubList(c, a, q),
    read: readout(c, a, q),
  };
}
