// Markup for the config figure: the file on the left, and on the right the
// bytes it asks for, drawn at one scale whatever the numbers are.

import { count, esc } from "#lib/format.ts";
import { LLAMA3_8B, SIZES, TRAFFIC, cost, problem, type Config, type Key, type Part, type Traffic } from "./model.ts";

/** One square, and squares in a row. */
export const SQUARE = 0.25e9;
export const PER_ROW = 20;
const MAX_ROWS = 40;
const CELL = 10;
/** NVIDIA's data sheet for the SXM module: bytes read a second, bytes held. */
const H100 = 3.35e12;
const HOLDS = 80e9;

const LINES = Object.keys(SIZES) as (Key | "hidden_act")[];

export const show = (key: Key, c: Config): string => {
  const v = c[key];
  if (key === "rope_theta") return Number.isInteger(v) ? `${v}.0` : `${v}`;
  if (key === "rms_norm_eps") return (v as number).toExponential().replace(/e-(\d)$/, "e-0$1");
  return `${v}`;
};

export const size = (bytes: number): string => {
  if (bytes === 0) return "0 GB";
  const [unit, by] = bytes >= 1e8 ? ["GB", 1e9] : bytes >= 1e5 ? ["MB", 1e6] : ["kB", 1e3];
  const n = bytes / by;
  return `${n >= 100 ? count(Math.round(n)) : n.toFixed(n < 1 && n > 0 ? 2 : 1)} ${unit}`;
};

const field = (name: string, value: string, label: string, chars: number) =>
  `<input type="text" inputmode="decimal" name="${name}" value="${esc(value)}" aria-label="${label}" style="--n:${chars}" autocomplete="off" spellcheck="false" disabled>`;
const steps = (name: string) =>
  `<span class="cf-steps"><button type="button" data-step="0.5" data-for="${name}" aria-label="Halve ${name}" disabled>½</button><button type="button" data-step="2" data-for="${name}" aria-label="Double ${name}" disabled>×2</button></span>`;

function line(key: Key | "hidden_act", c: Config, last: boolean): string {
  let value: string;
  let after = "";
  if (key === "hidden_act") value = `"silu"`;
  else if (key === "torch_dtype" || key === "tie_word_embeddings") {
    const text = key === "torch_dtype" ? `"${c[key]}"` : `${c[key]}`;
    value = `<button type="button" class="cf-flip" name="${key}" aria-label="Change ${key}" disabled>${text}</button>`;
  } else {
    const v = show(key, c);
    value = field(key, v, key, v.length);
    after = steps(key);
  }
  return `<div class="cf-line" data-key="${key}"><span class="cf-name">"${key}"</span>: ${value}${last ? "" : ","}${after}</div>`;
}

export interface Piece {
  part: Part;
  from: number;
  to: number;
  /** Every other conversation is lighter, so that they can be counted. */
  light?: boolean;
}

/** One continuous band of bytes, broken into rows like text. Conversations
    don't end where squares do, so their band has no squares. */
export function band(pieces: Piece[], label: string, squares = true): string {
  const row = SQUARE * PER_ROW;
  const total = pieces.length ? pieces[pieces.length - 1].to : 0;
  const rows = Math.min(MAX_ROWS, Math.max(1, Math.ceil(total / row - 1e-9)));
  const out: string[] = [];
  const n = (x: number) => +x.toFixed(2);
  for (const p of pieces) {
    // Pieces of one part and shade share a path; here each piece makes its own rects.
    let d = "";
    for (let r = Math.floor(p.from / row); r < rows && r * row < p.to; r++) {
      const a = Math.max(p.from / row - r, 0) * PER_ROW * CELL;
      const b = Math.min(p.to / row - r, 1) * PER_ROW * CELL;
      if (b > a) d += `M${n(a)} ${r * CELL}H${n(b)}v${CELL}H${n(a)}z`;
    }
    if (d) out.push(`<path class="cf-${p.part}${p.light ? " cf-light" : ""}" data-of="${p.part}" d="${d}"/>`);
  }
  let grid = "";
  if (squares) for (let x = 0; x <= PER_ROW; x++) grid += `M${x * CELL} 0V${rows * CELL}`;
  for (let y = 0; y <= rows; y++) grid += `M0 ${y * CELL}H${PER_ROW * CELL}`;
  const more = total > rows * row * (1 + 1e-9) ? `<p class="cf-more">and ${size(total - rows * row)} more, not drawn</p>` : "";
  return `<svg viewBox="0 0 ${PER_ROW * CELL} ${rows * CELL}" role="img" aria-label="${esc(label)}">${out.join("")}<path class="cf-grid" d="${grid}"/></svg>${more}`;
}

const key = (part: Part, name: string, bytes: number) => `<span class="cf-key" data-of="${part}"><i class="cf-${part}"></i>${name} ${size(bytes)}</span>`;

const was = (now: number, before: number): string => (size(now) === size(before) ? "" : ` <span class="cf-was">was ${size(before)}</span>`);

export function memory(c: Config, t: Traffic): string {
  const x = cost(c);
  const first = cost(LLAMA3_8B);
  const kvAll = x.kv * t.tokens * t.conversations;
  const weights: Piece[] = [
    { part: "ff", from: 0, to: x.ff },
    { part: "attention", from: x.ff, to: x.ff + x.attention },
    { part: "vocabulary", from: x.ff + x.attention, to: x.weights },
  ];
  const each = x.kv * t.tokens;
  const drawn = Math.min(t.conversations, 2000);
  const kv: Piece[] = each ? Array.from({ length: drawn }, (_, i) => ({ part: "kv" as Part, from: i * each, to: (i === drawn - 1 ? t.conversations : i + 1) * each, light: i % 2 === 1 })) : [];
  const held = x.weights + kvAll;
  const read = x.read + kvAll;
  const ms = (read / H100) * 1e3;
  return [
    `<p class="cf-head"><b>${size(x.weights)}</b> weights, one copy${was(x.weights, first.weights)}</p>`,
    band(weights, `Weights: ${size(x.weights)}, of which feed-forward ${size(x.ff)}, attention ${size(x.attention)}, vocabulary ${size(x.vocabulary)}`),
    `<p class="cf-keys">${key("ff", "feed-forward", x.ff)}${key("attention", "attention", x.attention)}${key("vocabulary", "vocabulary", x.vocabulary)}</p>`,
    `<p class="cf-head"><b>${size(kvAll)}</b> keys and values${was(kvAll, first.kv * TRAFFIC.tokens * TRAFFIC.conversations)}</p>`,
    band(kv, `Keys and values: ${size(kvAll)} for ${t.conversations} conversations`, false),
    `<p class="cf-keys">${each ? `<span class="cf-key" data-of="kv"><i class="cf-kv"></i><i class="cf-kv cf-light"></i>each stripe a conversation, ${size(each)}</span>` : ""}<span>${count(x.kv / 1024)} KiB a token</span></p>`,
    `<p class="cf-read">Together <b>${size(held)}</b>${held > HOLDS ? ", more than the 80 GB of an H100" : " of the 80 GB in an H100"}.</p>`,
    `<p>One more token for ${t.conversations === 1 ? "the conversation" : "each conversation"} takes reading <b>${size(read)}</b>, ${c.tie_word_embeddings ? "all of it" : "all but the table of input vectors"}: at least <b>${ms < 10 ? ms.toFixed(1) : count(Math.round(ms))} ms</b>.</p>`,
  ].join("");
}

/** One line of totals, shown on a phone, where the drawing is below the screen. */
export function now(c: Config, t: Traffic): string {
  const x = cost(c);
  return `Weights <b>${size(x.weights)}</b>, keys and values <b>${size(x.kv * t.tokens * t.conversations)}</b>`;
}

export function render(): string {
  const c = LLAMA3_8B;
  if (problem(c)) throw new Error("the opening config");
  const lines = LINES.map((k, i) => line(k, c, i === LINES.length - 1)).join("");
  const n = (name: keyof Traffic) => field(name, `${TRAFFIC[name]}`, name === "tokens" ? "tokens in each conversation" : "conversations", `${TRAFFIC[name]}`.length);
  return [
    `<div class="cf-file"><div class="cf-code"><div>{</div>${lines}<div>}</div></div>`,
    `<p class="cf-traffic"><span>Running now: ${n("conversations")} ${steps("conversations")}</span><span>conversations of ${n("tokens")} ${steps("tokens")} tokens</span></p>`,
    `<p class="cf-foot"><span data-part="problem" role="status"></span><button type="button" name="reset" hidden>Put the file back</button></p>`,
    `<p class="cf-now" data-part="now" aria-hidden="true">${now(c, TRAFFIC)}</p></div>`,
    `<div class="cf-memory"><div data-part="memory">${memory(c, TRAFFIC)}</div><p class="cf-scale"><i></i>a square is a quarter of a gigabyte, a full row 5 GB</p></div>`,
  ].join("");
}
