// Markup for the game: a row per conversation and a column per request. A box
// is a prompt, with its size in thousand tokens. The band after it lasts for as
// long as the conversation is held.

import { type Board, BEST, NAMES, REQUESTS, ROOM, by, board, longestSilent, reused, total } from "./model.ts";

const N = REQUESTS.length;
export const SENT = REQUESTS.reduce((sum, r) => sum + r.size, 0);
export const LRU = reused(board(by(longestSilent)));

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const ago = (s: number): string => (s < 60 ? `${s} s` : `${Math.round(s / 60)} min`);
const col = (k: number): string => `${k + 2}`; // column 1 holds the names

export function statusHtml(b: Board): string {
  const r = REQUESTS[b.now];
  if (!b.over) return `<b>${r.who}</b> sends ${r.size}k. That makes ${total(b)}k and ${ROOM}k fit. <b>Drop one.</b>`;
  const mine = reused(b);
  return `${mine}k of ${SENT}k reused. Always dropping the longest silent reuses ${LRU}k, and the best possible is ${BEST}k.`;
}

export function rowsHtml(b: Board): string {
  const now = REQUESTS[b.now].at;
  return NAMES.map((who) => {
    const seen = REQUESTS.findIndex((r) => r.who === who) <= b.now;
    if (!seen) return `<div class="eg-row eg-unseen" aria-hidden="true"><span class="eg-name"></span></div>`;
    const held = b.held.get(who);
    const can = b.choices.includes(who);
    const silent = held && !b.over ? ago(now - REQUESTS[held.last].at) : "";
    const label = can ? `Drop ${who}: ${held!.size} thousand tokens, ${held!.uses === 1 ? "one prompt" : `${held!.uses} prompts`}, silent for ${silent}` : "";
    const name = can
      ? `<button type="button" class="eg-name" data-drop="${who}" aria-label="${label}"><b>${who}</b><small>${silent}</small></button>`
      : `<span class="eg-name"><b>${who}</b>${!b.over && held ? "<small>now</small>" : ""}</span>`;
    const bands = b.stays
      .filter((s) => s.who === who)
      .map((s) => `<i class="eg-held" style="grid-column:${col(s.from)}/${s.dropped ? col(s.to) : Number(col(s.to)) + 1}"></i>${s.dropped ? `<i class="eg-x" style="grid-column:${col(s.to)}">×</i>` : ""}`)
      .join("");
    const boxes = REQUESTS.map((r, k) => {
      if (r.who !== who || k > b.now) return "";
      const hit = b.hits[k];
      const kind = hit === 0 ? "computed" : hit < r.size ? "part" : "reused";
      return `<i class="eg-box eg-${kind}" style="grid-column:${col(k)};--share:${Math.round((hit / r.size) * 100)}%" title="${clock(r.at)}, ${r.size}k tokens, ${hit}k reused">${r.size}</i>`;
    }).join("");
    return `<div class="eg-row${can ? " eg-can" : ""}"${can ? ` data-drop="${who}"` : ""}>${name}${bands}${boxes}</div>`;
  }).join("");
}

export function render(): string {
  const b = board([]);
  return `<p class="eg-status" data-part="status" aria-live="polite">${statusHtml(b)}</p>
<p class="eg-head" aria-hidden="true"><span>silent for</span><span>prompts in the order they came, thousand tokens</span></p>
<div class="eg-board" data-part="rows" style="--n:${N}">${rowsHtml(b)}</div>
<p class="eg-foot"><span class="eg-key"><i class="eg-computed"></i> read <i class="eg-reused"></i> reused <i class="eg-held"></i> in memory <i class="eg-x">×</i> dropped</span><button type="button" name="again" hidden>Start over</button></p>`;
}
