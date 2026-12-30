import { esc } from "#lib/format.ts";
import { MESSAGES, flip, hex, send, type Outcome, type Scheme } from "./model.ts";

export type Wire = "count" | "flag" | "cobs";

export interface State {
  at: number;
  bit: number;
}

/** "7,0": bit 0 of byte 7 is turned over. "none": the stream as sent. */
export const parse = (s: string): State => {
  const [at, bit] = s.split(",").map(Number);
  return Number.isInteger(at) && Number.isInteger(bit) ? { at, bit } : { at: -1, bit: 0 };
};

const glyph = (v: number): string => (v > 32 && v < 127 ? esc(String.fromCharCode(v)) : "");

/** What the receiver took each byte for: part of a good frame, of a bad one, or of one it can't finish. */
function reading(o: Outcome): { cls: string; word: string }[] {
  const out = o.cells.map(() => ({ cls: "", word: "" }));
  for (const s of o.segments) {
    const [cls, word] = s.got ? ["good", "in a frame that arrives"] : s.waiting === undefined ? ["bad", "in a frame that fails"] : ["wait", "in a frame that never ends"];
    for (let i = s.start; i < s.end; i++) out[i] = { cls: `${cls}${i === s.start ? " first" : ""}${i === s.end - 1 ? " last" : ""}`, word };
  }
  return out;
}

const whose = (msg: number): string => (msg < 0 ? "" : `, message ${msg + 1}`);

export function cellsHtml(scheme: Wire, st: State, focus = Math.max(0, st.at), live = false): string {
  const o = flip(scheme, st.at, st.bit);
  const read = reading(o);
  return o.cells
    .map((c, i) => {
      const label = `Byte ${i + 1}: ${hex(c.v)}, ${c.role}${whose(c.msg)}${read[i].word ? `, ${read[i].word}` : ""}${i === st.at ? ", damaged" : ""}`;
      return `<button type="button" class="fw-c ${c.kind}${i === st.at ? " hit" : ""}" data-at="${i}" tabindex="${i === focus ? 0 : -1}" aria-label="${esc(label)}"${live ? "" : " disabled"}><b>${hex(c.v)}</b><i>${c.kind === "data" && c.msg !== 2 ? glyph(c.v) : ""}</i><u class="${read[i].cls}"></u></button>`;
    })
    .join("");
}

export function bitsHtml(scheme: Wire, st: State, live = false): string {
  if (st.at < 0) return `<span class="fw-what">Nothing is damaged.</span>`;
  const sent = send(scheme)[st.at];
  const now = sent.v ^ (1 << st.bit);
  const buttons = [7, 6, 5, 4, 3, 2, 1, 0]
    .map((k) => `<button type="button" data-bit="${k}" aria-pressed="${k === st.bit}" aria-label="Bit worth ${1 << k}, now ${(now >> k) & 1}"${live ? "" : " disabled"}>${(now >> k) & 1}</button>`)
    .join("");
  return `<span class="fw-what">Byte ${st.at + 1}, ${esc(sent.role)}: <b>${hex(sent.v)}</b> became <b>${hex(now)}</b></span><span class="fw-flip"><span>Its bits, one flipped:</span><span class="fw-bits">${buttons}</span></span>`;
}

/** Shown when the receiver is stuck. */
export function waiting(o: Outcome): string {
  const n = o.segments.at(-1)?.waiting;
  return n ? `The receiver is still waiting for ${n} more byte${n === 1 ? "" : "s"}.` : "";
}

/** The whole outcome in words, for a screen reader. */
export const verdict = (o: Outcome): string => `${o.ok.filter(Boolean).length} of 4 messages arrive. ${waiting(o)}`.trim();

const BARS = `<span><b class="k-bar"></b>frame accepted</span><span><b class="k-bad"></b>frame rejected</span><span><b class="k-wait"></b>end not found</span>`;
const KEY: Record<Wire, string> = {
  count: `<span><b class="k-mark"></b>count</span><span><b class="k-check">11</b>check</span>${BARS}`,
  flag: `<span><b class="k-mark"></b>flag</span><span><b class="k-help"></b>escape and the byte it changed</span><span><b class="k-check">11</b>check</span>${BARS}`,
  cobs: `<span><b class="k-mark"></b>end of a frame</span><span><b class="k-help"></b>distance to the next zero</span><span><b class="k-check">11</b>check</span>${BARS}`,
};
const TITLE: Record<Wire, string> = {
  count: "The four messages, each with its length in front.",
  flag: "The four messages, with 7E around them.",
  cobs: "The four messages in COBS, with 00 after each.",
};

export const namesHtml = (o: Outcome): string =>
  MESSAGES.map((m, i) => `<li class="${o.ok[i] ? "ok" : "lost"}"><span>${esc(m.name)}</span> <small>${o.ok[i] ? "arrives" : "lost"}</small></li>`).join("");

export function render(scheme: Wire, state: string): string {
  const st = parse(state);
  const o = flip(scheme, st.at, st.bit);
  return `<p class="fw-title">${TITLE[scheme]} <span data-part="hint" hidden>Press any byte to damage it.</span></p>
<div class="fw-wire" data-part="wire">${cellsHtml(scheme, st)}</div>
<div class="fw-pick" data-part="pick">${bitsHtml(scheme, st)}</div>
<ul class="fw-names" data-part="names" aria-hidden="true">${namesHtml(o)}</ul>
<p class="fw-say" data-part="say">${waiting(o)}</p><p class="fw-sr" data-part="sr" role="status"></p>
<div class="fw-key">${KEY[scheme]}</div>`;
}

export const NAME: Record<Scheme, string> = {
  count: "Count in front",
  flag: "Flag and escape",
  cobs: "COBS",
  bits: "Bit stuffing",
  clock: "Fixed length",
};
