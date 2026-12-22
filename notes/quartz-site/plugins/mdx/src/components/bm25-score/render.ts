// Build-time markup for the BM25 figure: the starting claim's map of the
// relevant abstract's rank over (k1, b), and the ranking at the starting
// point, from the same recorded data and code the client uses.

import recorded from "../../../../../../content/ml/nlp/reading/information-retrieval-experiments/bm25-figure.json";
import { esc } from "../../shared/format";
import { B_STEPS, K1_STEPS, rankMap, type Data } from "./model";
import { legend, mapSvg, picker, queryHtml, ranking, readout } from "./view";

export interface Props {
  query?: string | number;
  k1?: number;
  b?: number;
}

export function render(props: Props = {}): string {
  const data = recorded as unknown as Data;
  const qid = String(props.query ?? Object.keys(data.presets)[0]);
  const p = data.presets[qid];
  if (!p) throw new Error(`BM25Score: no recorded query ${qid}`);
  const index = (x: unknown, scale: number, n: number, d: number) =>
    typeof x === "number" && Number.isFinite(x) ? Math.min(n - 1, Math.max(0, Math.round(x * scale))) : d;
  const i = index(props.k1, 10, K1_STEPS, 9);
  const j = index(props.b, 20, B_STEPS, 8);
  const k1 = i / 10;
  const b = j / 20;
  const { html, rank } = ranking(data, p, k1, b);
  return `<figure class="bm" data-qid="${esc(qid)}" data-i="${i}" data-j="${j}">
${picker(data, qid)}
<div data-part="query">${queryHtml(data, p)}</div>
<div class="bm-mapbox">${mapSvg(rankMap(data, p), i, j, rank)}</div>
${legend()}
<p class="bm-readout" data-part="readout" aria-live="polite">${readout(data, p, k1, b, rank)}</p>
<div data-part="list">${html}</div>
<figcaption>BM25 (Lucene's form) computed in the browser from the recorded SciFact index entries for each claim's terms, so the ranks are over all ${data.N.toLocaleString("en-US")} abstracts. The map shades every <i>k</i><sub>1</sub> and <i>b</i> on a grid of 0.1 by 0.05 by the rank of the claim's judged-relevant abstract. Click or drag on the map, or focus the ring and use the arrow keys, to list the top five there. Bar segments are each term's contribution; hover a score for the sum. The dense rank is recorded, not computed.</figcaption>
</figure>`;
}
