// Build-time markup for the CSLS hubs figure. The build decodes the exported
// similarity matrix, computes both neighbour lists and the k-occurrence
// histogram for the default note, and renders them with the controls
// disabled; the client fetches the same JSON when the figure nears the
// viewport and redraws from draw.ts.

import raw from "../../../../../../content/ml/nlp/missing-link-discovery-csls-hubs/csls-hubs.json";
import { esc } from "../../shared/format";
import { DEFAULT_ID, figureBody, options } from "./draw";
import { analyze, decode, skewness, type Raw } from "./model";

export interface Props {
  src?: string;
}

export function render(props: Props = {}): string {
  const c = decode(raw as Raw);
  const a = analyze(c);
  const q = Math.max(0, c.ids.indexOf(DEFAULT_ID));
  const body = figureBody(c, a, q);
  const zc = a.nCos.filter((v) => v === 0).length;
  const zk = a.nCsls.filter((v) => v === 0).length;
  return [
    `<figure class="csls-hubs" data-src="${esc(props.src ?? "")}" data-q="${q}">`,
    `<label class="csls-hubs-pick">Query <select name="query" disabled>${options(c, q)}</select></label>`,
    `<div data-part="cols">${body.cols}</div>`,
    `<p class="csls-hubs-key">The number at the right of each row is the note's N₁₀ under that column's score; shaded rows are in only one of the two lists. Press a row or a hub to make it the query.</p>`,
    `<div data-part="hist">${body.hist}</div>`,
    `<div data-part="read" aria-live="polite">${body.read}</div>`,
    `<p class="csls-hubs-stats">Over all ${c.n} notes: largest N₁₀ <span class="csls-hubs-tcos">${Math.max(...a.nCos)}</span> under raw cosine and <span class="csls-hubs-tcsls">${Math.max(...a.nCsls)}</span> under CSLS; notes in no list ${zc} and ${zk}; skewness of N₁₀ ${skewness(a.nCos).toFixed(2)} and ${skewness(a.nCsls).toFixed(2)}.</p>`,
    `<figcaption>Document-view vectors of the site's notes from the link-discovery pipeline's no-download baseline (character n-gram hashing, 512 dimensions); CSLS = 2 cos(a, b) − r(a) − r(b), r the mean cosine to a note's ten nearest notes, as in the candidate generator. Computed in the browser from the exported similarity matrix.</figcaption>`,
    `</figure>`,
  ].join("");
}
