// A text, character by character, with the number of tokens that may come
// next above each one, on a log scale, and the state that decides it below.

import { count, esc } from "#lib/format.ts";
import { PRESETS, type Mask, type Shown } from "./model.ts";

export const TOKENS = 50256;
const BAR = 3.4;

const glyph = (ch: string): string => (ch === " " ? "␣" : ch === "\n" ? "↵" : esc(ch));
const barHeight = (n: number): string => `${((BAR * Math.log10(n + 1)) / Math.log10(TOKENS + 1)).toFixed(2)}rem`;

export function stripHtml(s: Shown, at: number): string {
  const chars = [...s.text];
  const lit = s.states[at];
  const cells = s.states.map((state, i) => {
    const m = s.masks[state] as Mask | undefined;
    const fresh = s.states[i - 1] !== state;
    const label = `${i ? `After ${chars.slice(0, i).join("")}` : "At the start"}: state ${state}${m ? `, ${count(m.count)} tokens allowed` : ""}`;
    return `<button type="button" name="at" value="${i}" aria-pressed="${i === at}" aria-label="${esc(label)}"${state === lit ? " data-same" : ""} disabled><span class="tm-count">${fresh && m ? (m.count || !s.ends.includes(state) ? count(m.count) : "end") : ""}</span><i style="height:${m ? barHeight(m.count) : 0}"></i><b>${i ? glyph(chars[i - 1]) : "start"}</b><small>${state}</small></button>`;
  });
  const dead = chars.slice(s.states.length - 1).map((ch) => `<span class="tm-dead"><b>${glyph(ch)}</b></span>`);
  return [...cells, ...dead].join("");
}

export function saysHtml(s: Shown, at: number): string {
  const state = s.states[at];
  const m = s.masks[state] as Mask | undefined;
  if (!m) return "Loading the vocabulary…";
  const head = `State ${state} allows <b>${count(m.count)}</b> of GPT-2’s ${count(TOKENS)} tokens`;
  const end = s.ends.includes(state) ? (m.count ? " The text may also end here." : " The text ends here.") : "";
  return `${head}${m.sample.length ? `${m.count > m.sample.length ? ", among them" : ":"} ${m.sample.map((t) => `<code>${[...t].map(glyph).join("")}</code>`).join(" ")}` : "."}${m.sample.length && end ? "." : ""}${end}`;
}

export function tallyHtml(s: Shown): string {
  const chars = [...s.text].length;
  const taken = s.states.length - 1;
  const used = new Set(s.states).size;
  const wrong = taken < chars ? `<span class="tm-wrong">The pattern has no place for “${glyph([...s.text][taken])}” after character ${taken}, so no token could have written it.</span> ` : "";
  return `${wrong}${count(taken)} character${taken === 1 ? "" : "s"}, <b>${used} state${used === 1 ? "" : "s"}</b>, each with one mask. The pattern has ${s.size} states, so no text will ever need more masks than that.`;
}

export function render(s: Shown, at: number): string {
  const presets = PRESETS.map((p, i) => `<button type="button" name="preset" value="${i}" aria-pressed="${p.pattern === s.pattern}" disabled>${p.name}</button>`).join("");
  return `<label class="tm-line"><span>pattern</span><input type="text" name="pattern" value="${esc(s.pattern)}" maxlength="160" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" disabled></label>
<label class="tm-line"><span>text so far</span><input type="text" name="text" value="${esc(s.text)}" maxlength="90" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" disabled></label>
<div class="tm-presets" role="group" aria-label="Patterns to start from">${presets}</div>
<p class="tm-head">tokens allowed next (log scale), and below each character the state it leads to</p>
<div class="tm-strip" data-part="strip" role="group" aria-label="The text, one character at a time">${stripHtml(s, at)}</div>
<p class="tm-tally" data-part="tally" aria-live="polite">${tallyHtml(s)}</p>
<p class="tm-says" data-part="says">${saysHtml(s, at)}</p>`;
}
