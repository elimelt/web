// Markup for the replay: a row per conversation and a column per request. A box
// is a prompt, with its size in thousand tokens. The band after it lasts for as
// long as the conversation is held, and is as thick as the conversation is long.

import { type Board, type Stay, BEST, NAMES, REQUESTS, ROOM, by, board, longestSilent, reused, total } from "./model.ts";

const N = REQUESTS.length;
export const SENT = REQUESTS.reduce((sum, r) => sum + r.size, 0);
export const LRU = reused(board(by(longestSilent)));

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const spoken = (s: number): string => (s < 60 ? `${s} seconds` : `${Math.floor(s / 60)} minutes ${s % 60} seconds`);
const col = (k: number): string => `${k + 2}`; // column 1 holds the names

export const NAME = { silent: "LRU", best: "Optimal", own: "Your evictions" };
export type By = keyof typeof NAME;

export function statusHtml(b: Board, who: By): string {
  const r = REQUESTS[b.now];
  const mine = reused(b);
  if (!b.over) return `<b>${r.who}</b> sends ${r.size}k tokens. That makes ${total(b)}k, and ${ROOM}k fit. <b>Choose one to evict.</b> Reused so far: ${mine}k.`;
  const others = { silent: `The optimal choice reuses ${BEST}k.`, best: `LRU reuses ${LRU}k.`, own: `LRU reuses ${LRU}k, and the optimal choice ${BEST}k.` };
  return `<b>${NAME[who]}: ${mine}k of ${SENT}k tokens reused.</b> ${others[who]}`;
}

/** Heads the first column, which has sizes and times only while there is a choice. */
export const namesHead = (b: Board): string => (b.over ? "conversation" : "size, idle for");

/** A conversation's length at the end of a stay. */
const sizeIn = (s: Stay): number => REQUESTS.filter((r, k) => r.who === s.who && k >= s.from && k <= s.to - (s.dropped ? 1 : 0)).at(-1)!.size;

export function rowsHtml(b: Board): string {
  const now = REQUESTS[b.now].at;
  const seen = NAMES.filter((who) => REQUESTS.findIndex((r) => r.who === who) <= b.now);
  const unseen = NAMES.length - seen.length; // their rows are kept free, so the page below doesn't move
  const left = N - 1 - b.now;
  // What is still to come lies covered, in its own columns.
  const words = left > 3 ? `${left} more prompts to come` : "";
  const rest = `${unseen ? `<div class="eg-free" style="--rows:${unseen}"></div>` : ""}${left ? `<p class="eg-rest" style="--left:${left}">${words}</p>` : ""}`;
  return seen.map((who) => {
    const held = b.held.get(who);
    const can = b.choices.includes(who);
    const silence = held && !b.over ? now - REQUESTS[held.last].at : 0;
    const label = can ? `Evict ${who}: ${held!.size} thousand tokens, ${held!.uses === 1 ? "one prompt" : `${held!.uses} prompts`}, idle for ${spoken(silence)}` : "";
    const name = can
      ? `<button type="button" class="eg-name" data-drop="${who}" aria-label="${label}"><b>${who}</b><small>${held!.size}k</small><small>${clock(silence)}</small><i>×</i></button>`
      : `<span class="eg-name"><b>${who}</b>${!b.over && held ? "<small>now</small>" : ""}</span>`;
    const bands = b.stays
      .filter((s) => s.who === who)
      .map((s) => `<i class="eg-held" style="grid-column:${col(s.from)}/${s.dropped ? col(s.to) : Number(col(s.to)) + 1};--k:${sizeIn(s)}"></i>${s.dropped ? `<i class="eg-x" style="grid-column:${col(s.to)}">×</i>` : ""}`)
      .join("");
    const boxes = REQUESTS.map((r, k) => {
      if (r.who !== who || k > b.now) return "";
      const hit = b.hits[k];
      const kind = hit === 0 ? "computed" : hit < r.size ? "part" : "reused";
      return `<i class="eg-box eg-${kind}" style="grid-column:${col(k)};--share:${Math.round((hit / r.size) * 100)}%" title="${clock(r.at)}, ${r.size}k tokens, ${hit}k reused">${r.size}</i>`;
    }).join("");
    return `<div class="eg-row${can ? " eg-can" : ""}"${can ? ` data-drop="${who}"` : ""}>${name}${bands}${boxes}</div>`;
  }).join("") + rest;
}

export function render(): string {
  const b = board(by(longestSilent));
  return `<p class="eg-status" data-part="status" aria-live="polite">${statusHtml(b, "silent")}</p>
<p class="eg-head" aria-hidden="true"><span data-part="names">${namesHead(b)}</span><span>prompts in order, in thousand tokens</span></p>
<div class="eg-board" data-part="rows" style="--n:${N}">${rowsHtml(b)}</div>
<p class="eg-foot"><span class="eg-key"><i class="eg-computed"></i> computed <i class="eg-reused"></i> reused <i class="eg-held"></i> in memory, thicker for more tokens <i class="eg-x">×</i> evicted</span><button type="button" name="again" hidden>Choose the evictions</button></p>`;
}
