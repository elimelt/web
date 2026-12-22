// Markup for the regex mask figure: a regex field and an output field above
// the minimal DFA of the regex, with the state the output has reached, and
// beside it the GPT-2 tokens allowed next, found by walking every token's
// characters through the DFA. The vocabulary (472 kB) is fetched when the
// figure nears the viewport; the build renders the default state's token
// panel from initial.json, which the tests recompute from the vocabulary.

import { esc } from "../../shared/format";
import { RegexError, compile, edgeSets, setLabel, walk, type Dfa, type Mask } from "./model";
import initialJson from "../../../../../../content/ml/serving-systems/structured-output-regex-mask/initial.json";

export const VOCAB_SRC = "/ml/serving-systems/structured-output-regex-mask/gpt2-vocab.json";
export const VOCAB_SIZE = 50256;

export const PRESETS: Record<string, { label: string; regex: string; output: string }> = {
  json: { label: "JSON object", regex: '\\{"name": "[A-Za-z ]*", "age": [0-9]+\\}', output: '{"name": "Ada' },
  number: { label: "number", regex: "-?(0|[1-9][0-9]*)(\\.[0-9]+)?", output: "3" },
  date: { label: "date", regex: "[0-9]{4}-[0-9]{2}-[0-9]{2}", output: "2026-1" },
  choice: { label: "choice", regex: "(yes|no|maybe)", output: "" },
};

export interface State {
  preset: string;
  regex: string;
  output: string;
}

export function initialState(props: { preset?: string } = {}): State {
  const preset = props.preset && props.preset in PRESETS ? props.preset : "json";
  return { preset, regex: PRESETS[preset].regex, output: PRESETS[preset].output };
}

/** The token panel's content: counts and two samples of allowed tokens. */
export interface Summary {
  allowed: number;
  dead: number;
  skipped: number;
  multi: number;
  acceptsInside: number;
  /** [id, text, end state, state changes] */
  within: [number, string, number, number][];
  crossing: [number, string, number, number][];
}

export const INITIAL = (initialJson as unknown as Record<string, Summary>).json;
export const INITIALS = initialJson as unknown as Record<string, Summary>;
const SAMPLE = 24;

export function summarize(res: Mask, vocab: (string | null)[]): Summary {
  const crossing = res.allowed.filter((a) => a.changes > 1);
  const rest = res.allowed.filter((a) => a.changes <= 1);
  // Prefer multi-character tokens in the sample; single characters fill the rest.
  const within = [...rest.filter((a) => [...vocab[a.id]!].length > 1), ...rest.filter((a) => [...vocab[a.id]!].length <= 1)];
  const row = (a: (typeof res.allowed)[number]): [number, string, number, number] => [a.id, vocab[a.id]!, a.to, a.changes];
  return {
    allowed: res.allowed.length,
    dead: res.dead,
    skipped: res.skipped,
    multi: res.multi,
    acceptsInside: res.acceptsInside,
    within: within.slice(0, SAMPLE).map(row),
    crossing: crossing.slice(0, SAMPLE).map(row),
  };
}

// ---- The automaton.

export type Compiled = { ok: true; dfa: Dfa } | { ok: false; error: string };

export function tryCompile(regex: string): Compiled {
  try {
    const dfa = compile(regex);
    if (dfa.start < 0) return { ok: false, error: "The pattern matches no string." };
    return { ok: true, dfa };
  } catch (e) {
    if (e instanceof RegexError) return { ok: false, error: `Cannot compile: ${e.message}.` };
    throw e;
  }
}

export interface Position {
  /** The state after the output, or -1 if the output left the language. */
  state: number;
  /** The last live state and the characters consumed before the output died. */
  last: number;
  consumed: number;
  path: number[];
}

export function position(dfa: Dfa, output: string): Position {
  const w = walk(dfa, dfa.start, output);
  return { state: w.state, last: w.path[w.path.length - 1], consumed: w.consumed, path: w.path };
}

const PER_ROW = 8;
const MAX_DRAWN = 48;
export const DW = 640;
const R = 14;
const ROW_H = 92;
const COL_H = 66;

/**
 * State positions. An automaton at most nine layers deep is
 * drawn in layers, left to right; a deeper one (a long chain, such as a
 * literal) runs in rows of eight in breadth-first order, wrapping like text.
 */
export function layout(dfa: Dfa): { x: number[]; y: number[]; H: number; snake: boolean } {
  const n = dfa.trans.length;
  // Longest-path layers over the edges that go forward in breadth-first
  // order (state numbers are breadth-first, so those edges form a DAG); an
  // edge back to an earlier state does not push its target right.
  const depth = new Array<number>(n).fill(0);
  for (let q = 0; q < n; q++) for (const t of dfa.trans[q]) if (t > q) depth[t] = Math.max(depth[t], depth[q] + 1);
  const layers = Math.max(...depth) + 1;
  const x: number[] = [];
  const y: number[] = [];
  if (layers <= 9) {
    const cols: number[][] = Array.from({ length: layers }, () => []);
    for (let q = 0; q < n; q++) cols[depth[q]].push(q);
    const tall = Math.max(...cols.map((c) => c.length));
    const H = 44 + (tall - 1) * COL_H + 30;
    const step = layers > 1 ? (DW - 80) / (layers - 1) : 0;
    cols.forEach((c, d) =>
      c.forEach((q, k) => {
        x[q] = 44 + d * step;
        y[q] = 44 + (k + (tall - c.length) / 2) * COL_H;
      }),
    );
    return { x, y, H, snake: false };
  }
  for (let q = 0; q < n; q++) {
    x[q] = 34 + (q % PER_ROW) * ((DW - 68) / (PER_ROW - 1));
    y[q] = 44 + Math.floor(q / PER_ROW) * ROW_H;
  }
  return { x, y, H: y[n - 1] + 40, snake: true };
}

const clip = (s: string, n: number) => ([...s].length > n ? [...s].slice(0, n - 1).join("") + "…" : s);

export function dfaSvg(dfa: Dfa, pos: Position | null, marker = "regex-mask-arrow"): string {
  const n = dfa.trans.length;
  if (n > MAX_DRAWN) return `<p class="regex-mask-big">The minimal DFA has ${n} states, too many to draw here; the token panel still uses it.</p>`;
  const L = layout(dfa);
  const xOf = (q: number) => L.x[q];
  const yOf = (q: number) => L.y[q];
  const H = L.H;
  const out: string[] = [`<defs><marker id="${marker}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" class="regex-mask-head"/></marker></defs>`];
  const labels: string[] = [];
  for (const e of edgeSets(dfa)) {
    const full = setLabel(e.set);
    const lab = esc(clip(full, 9));
    const x1 = xOf(e.from);
    const y1 = yOf(e.from);
    const x2 = xOf(e.to);
    const y2 = yOf(e.to);
    const cls = `regex-mask-edge" data-edge="${e.from}-${e.to}`;
    let d: string;
    let lx: number;
    let ly: number;
    if (e.from === e.to) {
      d = `M${x1 - 7} ${y1 - R + 2}C${x1 - 20} ${y1 - R - 26} ${x1 + 20} ${y1 - R - 26} ${x1 + 7} ${y1 - R + 2}`;
      lx = x1;
      ly = y1 - R - 22;
    } else if ((L.snake && y1 === y2 && Math.abs(e.to - e.from) === 1) || (!L.snake && x2 > x1 && x2 - x1 < (DW - 80) / 2 && !between(L, e.from, e.to))) {
      // A straight arrow: neighbours in a row, or adjacent layers.
      const len = Math.hypot(x2 - x1, y2 - y1);
      const ux = (x2 - x1) / len;
      const uy = (y2 - y1) / len;
      d = `M${x1 + ux * R} ${y1 + uy * R}L${x2 - ux * (R + 1)} ${y2 - uy * (R + 1)}`;
      lx = (x1 + x2) / 2 - uy * 7;
      ly = (y1 + y2) / 2 - 4 + (uy === 0 ? 0 : ux * 3);
    } else if (L.snake && e.to === e.from + 1) {
      // Row wrap: down from the end of one row, back along under it, down to the start of the next.
      const mid = y1 + 30;
      d = `M${x1} ${y1 + R}V${mid}H${x2}V${y2 - R - 1}`;
      lx = x1 - 16;
      ly = mid - 4;
    } else {
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const len = Math.hypot(x2 - x1, y2 - y1);
      const base = (e.to > e.from ? 1 : -1) * Math.min(46, 14 + len * 0.18);
      const nx = -(y2 - y1) / len;
      const ny = (x2 - x1) / len;
      // Try bends on either side, growing, until the curve clears every other state.
      const clear = (cx: number, cy: number) => {
        for (let t = 0.08; t < 0.95; t += 0.06) {
          const px = (1 - t) * (1 - t) * x1 + 2 * t * (1 - t) * cx + t * t * x2;
          const py = (1 - t) * (1 - t) * y1 + 2 * t * (1 - t) * cy + t * t * y2;
          for (let q = 0; q < n; q++) if (q !== e.from && q !== e.to && Math.hypot(px - xOf(q), py - yOf(q)) < R + 7) return false;
        }
        return true;
      };
      let cx = mx + nx * base;
      let cy = my + ny * base;
      for (const k of [1, -1, 1.8, -1.8, 2.8, -2.8]) {
        const tx = mx + nx * base * k;
        const ty = my + ny * base * k;
        if (clear(tx, ty)) {
          cx = tx;
          cy = ty;
          break;
        }
      }
      const ang = Math.atan2(y2 - cy, x2 - cx);
      const ang0 = Math.atan2(cy - y1, cx - x1);
      d = `M${x1 + Math.cos(ang0) * R} ${y1 + Math.sin(ang0) * R}Q${cx} ${cy} ${x2 - Math.cos(ang) * (R + 1)} ${y2 - Math.sin(ang) * (R + 1)}`;
      lx = (x1 + 2 * cx + x2) / 4;
      ly = (y1 + 2 * cy + y2) / 4 + 3;
    }
    out.push(`<path class="${cls}" d="${d}" marker-end="url(#${marker})"><title>${esc(full)}</title></path>`);
    labels.push(`<text class="regex-mask-elab" data-edge="${e.from}-${e.to}" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle">${lab}</text>`);
  }
  out.push(`<path class="regex-mask-start" d="M${xOf(0) - 32} ${yOf(0)}L${xOf(0) - R - 1} ${yOf(0)}" marker-end="url(#${marker})"/>`);
  for (let i = 0; i < n; i++) {
    const cur = pos && pos.state === i;
    const stuck = pos && pos.state < 0 && pos.last === i;
    const cls = `regex-mask-node${cur ? " regex-mask-cur" : ""}${stuck ? " regex-mask-stuck" : ""}${dfa.accepting[i] ? " regex-mask-acc" : ""}`;
    out.push(`<g class="${cls}" data-state="${i}"><circle cx="${xOf(i)}" cy="${yOf(i)}" r="${R}"/>${dfa.accepting[i] ? `<circle class="regex-mask-ring" cx="${xOf(i)}" cy="${yOf(i)}" r="${R - 3.5}"/>` : ""}<text x="${xOf(i)}" y="${yOf(i) + 4}" text-anchor="middle">${i}</text></g>`);
  }
  return `<svg class="regex-mask-svg" viewBox="0 0 ${DW} ${H}" style="aspect-ratio: ${DW} / ${H}" role="img" aria-label="Minimal DFA with ${n} states${pos && pos.state >= 0 ? `; the output is in state ${pos.state}` : ""}">${out.join("")}${labels.join("")}</svg>`;
}

/** True when a straight segment from a to b would pass through another state. */
function between(L: { x: number[]; y: number[] }, a: number, b: number): boolean {
  const [x1, y1, x2, y2] = [L.x[a], L.y[a], L.x[b], L.y[b]];
  const len = Math.hypot(x2 - x1, y2 - y1);
  return L.x.some((x, q) => {
    if (q === a || q === b) return false;
    const t = ((x - x1) * (x2 - x1) + (L.y[q] - y1) * (y2 - y1)) / (len * len);
    if (t <= 0 || t >= 1) return false;
    return Math.hypot(x1 + t * (x2 - x1) - x, y1 + t * (y2 - y1) - L.y[q]) < R + 4;
  });
}

export function statusHtml(dfa: Dfa, pos: Position, output: string): string {
  const n = dfa.trans.length;
  if (pos.state < 0) {
    const chars = [...output];
    return `The output leaves the language at character ${pos.consumed + 1} (<code>${esc(visible(chars[pos.consumed] ?? ""))}</code>), after state ${pos.last}: no continuation can match, so every token is masked.`;
  }
  return `${n} states. The output is in state <strong>${pos.state}</strong>${dfa.accepting[pos.state] ? ", an accepting state: it may end here, with end of sequence as one more allowed token" : ""}.`;
}

// ---- The token panel.

export const visible = (s: string): string => s.replace(/ /g, "␣").replace(/\n/g, "⏎").replace(/\t/g, "⇥").replace(/\r/g, "↵");

function tokenButtons(rows: Summary["within"], disabled: boolean, dfa: Dfa | null, state: number): string {
  if (!rows.length) return `<span class="regex-mask-none">none</span>`;
  return rows
    .map(([id, text, to, changes]) => {
      const path = dfa && state >= 0 ? walk(dfa, state, text).path.join(" ") : "";
      return `<button type="button" name="tok" class="regex-mask-tok" data-text="${esc(text)}" data-path="${path}" title="token ${id}: ends in state ${to}, ${changes} state ${changes === 1 ? "change" : "changes"}" aria-label="Append token ${id}, ${esc(JSON.stringify(text))}"${disabled ? " disabled" : ""}>${esc(visible(text))}</button>`;
    })
    .join("");
}

export function panelHtml(sum: Summary | null, disabled: boolean, dfa: Dfa | null = null, state = -1): string {
  if (!sum) return `<p class="regex-mask-counts">Loading the GPT-2 vocabulary (50,256 tokens)…</p>`;
  const fmt = (v: number) => v.toLocaleString("en-US");
  return [
    `<p class="regex-mask-counts"><strong>${fmt(sum.allowed)}</strong> allowed, ${fmt(sum.dead)} masked, of ${fmt(VOCAB_SIZE)} tokens (${fmt(sum.skipped)} byte fragments left out). <span class="regex-mask-cross">${fmt(sum.multi)}</span> allowed tokens change state more than once, and ${fmt(sum.acceptsInside)} pass through an accepting state before their last character.</p>`,
    `<p class="regex-mask-sub">Crossing several transitions</p>`,
    `<div class="regex-mask-toks regex-mask-crossing">${tokenButtons(sum.crossing, disabled, dfa, state)}</div>`,
    `<p class="regex-mask-sub">Within one transition</p>`,
    `<div class="regex-mask-toks">${tokenButtons(sum.within, disabled, dfa, state)}</div>`,
  ].join("");
}

const CAPTION =
  "Computed in your browser. The regex is compiled to a DFA (Thompson's construction, subset construction, then minimization), and every token of GPT-2's 50,256-token BPE vocabulary is walked through it from the output's state; byte fragments that are not whole UTF-8 characters are left out. Edit the regex or the output, or click an allowed token to append it; hovering or focusing a token traces its walk through the automaton. Double circles accept.";

export function render(props: { preset?: string } = {}): string {
  const s = initialState(props);
  const c = tryCompile(s.regex);
  if (!c.ok) throw new Error(`RegexMask: preset ${s.preset} does not compile`);
  const pos = position(c.dfa, s.output);
  const sum = INITIALS[s.preset] ?? null;
  return [
    `<figure class="regex-mask" data-preset="${s.preset}" data-src="${VOCAB_SRC}">`,
    `<div class="regex-mask-fields">`,
    `<label class="regex-mask-field"><span>Regex</span><input type="text" name="regex" value="${esc(s.regex)}" spellcheck="false" autocomplete="off" disabled></label>`,
    `<label class="regex-mask-field"><span>Output so far</span><input type="text" name="output" value="${esc(s.output)}" spellcheck="false" autocomplete="off" disabled></label>`,
    `<label class="regex-mask-preset"><span>Example</span><select name="preset" disabled>${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}"${k === s.preset ? " selected" : ""}>${esc(p.label)}</option>`).join("")}</select></label>`,
    `</div>`,
    `<div class="regex-mask-main">`,
    `<div class="regex-mask-auto"><div class="regex-mask-dfa" data-part="dfa">${dfaSvg(c.dfa, pos)}</div><p class="regex-mask-status" data-part="status" aria-live="polite">${statusHtml(c.dfa, pos, s.output)}</p></div>`,
    `<div class="regex-mask-panel" data-part="panel">${panelHtml(sum, true, c.dfa, pos.state)}</div>`,
    `</div>`,
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}
