// Markup for the within-stepper. The build renders step 0 of the chosen
// evaluation with its controls disabled; the client redraws the same parts
// with these functions as the reader steps or switches evaluation.

import { esc } from "../../shared/format";
import { BOX_H, BOX_W, EDGES, modeKey, ROW_Y, run, VERTICES, VIEW_H, VIEW_W, type Mode, type Step } from "./model";

export interface Props {
  mode?: unknown;
}

export interface State {
  mode: Mode;
  steps: Step[];
  step: number;
  /** Id prefix for the SVG markers, unique per figure instance. */
  ids: string;
}

export function stateFor(mode: unknown, ids = "ws"): State {
  const m = modeKey(mode);
  return { mode: m, steps: run(m), step: 0, ids };
}

export const MODE_LABEL: Record<Mode, string> = {
  backward: "From the locations",
  forward: "From the people",
  document: "Documents",
};

/** Font sizes of the SVG text classes in viewBox units: desktop, phone (style.scss). */
export const FONT = { "ws-name": [13, 19], "ws-elabel": [11, 16] } as const;

const cy = (v: number) => ROW_Y[VERTICES[v].row];

/** Endpoints of an edge: top centre of the tail's box to bottom centre of the head's box. */
export function edgeEnds(i: number): [number, number, number, number] {
  const e = EDGES[i];
  return [VERTICES[e.tail].x, cy(e.tail) - BOX_H / 2, VERTICES[e.head].x, cy(e.head) + BOX_H / 2 + 1];
}

/** Position of the label of a born_in or lives_in edge, 28% of the way from the person. */
export function edgeLabelAt(i: number): [number, number] {
  const [x1, y1, x2, y2] = edgeEnds(i);
  return [x1 + (x2 - x1) * 0.28, y1 + (y2 - y1) * 0.28];
}

export function graphSvg(state: State): string {
  const s = state.steps[state.step];
  const hot = new Set(s.edges);
  const cls = (v: number) => {
    const c = ["ws-node", VERTICES[v].kind === "person" ? "ws-person" : "ws-loc"];
    if (s.matched.includes(v)) c.push("ws-match");
    else if (s.rejected.includes(v)) c.push("ws-reject");
    else if (s.frontier.includes(v)) c.push("ws-frontier");
    else if (s.done.includes(v)) c.push("ws-done");
    if (s.chain.includes(v)) c.push("ws-chain");
    return c.join(" ");
  };
  const edges = EDGES.map((e, i) => {
    const [x1, y1, x2, y2] = edgeEnds(i);
    const h = hot.has(i);
    const what = e.label === "within" ? "within" : e.label === "born_in" ? "born in" : "lives in";
    return `<line class="ws-edge ws-${e.label}${h ? " ws-hot" : ""}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#${state.ids}-${h ? "hot" : "arrow"})"><title>${esc(`${VERTICES[e.tail].name} ${what} ${VERTICES[e.head].name}`)}</title></line>`;
  });
  const labels = EDGES.flatMap((e, i) => {
    if (e.label === "within") return [];
    const [x, y] = edgeLabelAt(i);
    return [`<text class="ws-elabel" text-anchor="middle" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${e.label === "born_in" ? "born in" : "lives in"}</text>`];
  });
  const nodes = VERTICES.map((v, i) => {
    const y = cy(i);
    const r = v.kind === "person" ? BOX_H / 2 : 5;
    return `<g class="${cls(i)}"><title>${esc(v.name)}</title><rect x="${v.x - BOX_W / 2}" y="${y - BOX_H / 2}" width="${BOX_W}" height="${BOX_H}" rx="${r}"/><text class="ws-name" text-anchor="middle" x="${v.x}" y="${y}">${esc(v.label)}</text></g>`;
  });
  const marker = (id: string) =>
    `<marker id="${state.ids}-${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="ws-head-${id}" d="M0,0 L10,5 L0,10 z"/></marker>`;
  const aria = `Graph of ${VERTICES.length} vertices and ${EDGES.length} edges, ${MODE_LABEL[state.mode].toLowerCase()} evaluation, step ${state.step} of ${state.steps.length - 1}: ${s.phase}.`;
  return `<svg class="ws-svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" role="img" aria-label="${esc(aria)}"><defs>${marker("arrow")}${marker("hot")}</defs>${edges.join("")}${nodes.join("")}${labels.join("")}</svg>`;
}

export function tableHtml(state: State): string {
  const s = state.steps[state.step];
  const head = state.mode === "document" ? "Document read" : "Working table";
  const final = state.step === state.steps.length - 1;
  const k = final ? "Answer" : state.step === 0 ? `${head} <span class="ws-dim">· not started</span>` : `${head} <span class="ws-dim">· ${esc(s.phase)}</span>`;
  const rows = s.working.length ? s.working.map((w) => `<span class="ws-row">${esc(w)}</span>`).join("") : `<span class="ws-row ws-dim">empty</span>`;
  return `<span class="ws-k">${k}</span><span class="ws-rows">${rows}</span>`;
}

export function tallyHtml(state: State): string {
  const s = state.steps[state.step];
  if (state.mode === "document") return `documents read <b>${s.docs}</b> · edges read <b>0</b>`;
  return `rows produced <b>${s.rows}</b> · index searches <b>${s.searches}</b>`;
}

/** The final counters of all three evaluations, for the line under the legend. */
export function compareHtml(): string {
  const last = (m: Mode) => {
    const st = run(m);
    return st[st.length - 1];
  };
  const b = last("backward");
  const f = last("forward");
  const d = last("document");
  return `Whole query on this graph: from the locations ${b.rows} rows and ${b.searches} index searches; from the people ${f.rows} rows and ${f.searches} searches; documents ${d.docs} reads.`;
}

export function stepLabel(state: State): string {
  return `${state.step} / ${state.steps.length - 1}`;
}

export function render(props: Props = {}): string {
  const state = stateFor(props.mode);
  const s = state.steps[0];
  const modes = (Object.keys(MODE_LABEL) as Mode[])
    .map((m) => `<button type="button" name="${m}" aria-pressed="${m === state.mode}" disabled>${MODE_LABEL[m]}</button>`)
    .join("");
  return `<figure class="ws" data-mode="${state.mode}" aria-label="Who was born within the United States and lives within Europe, evaluated three ways">
<div class="ws-modes" role="group" aria-label="Evaluation">${modes}</div>
<div class="ws-graph" data-part="graph">${graphSvg(state)}</div>
<div class="ws-table" data-part="table">${tableHtml(state)}</div>
<p class="ws-result" data-part="result">${esc(s.result)}</p>
<div class="ws-steps">
<button type="button" name="first" aria-label="Back to the start" disabled>⏮</button>
<button type="button" name="prev" aria-label="Previous step" disabled>◀</button>
<button type="button" name="next" aria-label="Next step" disabled>▶</button>
<button type="button" name="last" aria-label="Last step" disabled>⏭</button>
<output name="step">${stepLabel(state)}</output>
<span class="ws-tally" data-part="tally">${tallyHtml(state)}</span>
</div>
<p class="ws-narration" data-part="narration" aria-live="polite">${esc(s.text)}</p>
<p class="ws-legend" aria-hidden="true"><span><i class="ws-sw ws-sw-frontier"></i>working table</span><span><i class="ws-sw ws-sw-done"></i>already in a result</span><span><i class="ws-key"></i>edge followed in this step</span><span><i class="ws-sw ws-sw-chain"></i>copied into the document</span><span><i class="ws-sw ws-sw-match"></i>answer</span><span><i class="ws-sw ws-sw-reject"></i>rejected</span></p>
<p class="ws-compare">${compareHtml()}</p>
<figcaption>Recursive queries evaluated in the browser on the graph of Kleppmann's Figure 2-5 plus Canada, Utah and Wales. Edges point from tail to head (a location to the location it is within). From the locations follows PostgreSQL's working-table iteration of the book's recursive CTEs; from the people evaluates the same question upwards with UNION ALL; documents scans one denormalized document per person. Index searches count one lookup per working-table row (on head_vertex or tail_vertex), not the name lookups that seed the recursion.</figcaption>
</figure>`;
}
