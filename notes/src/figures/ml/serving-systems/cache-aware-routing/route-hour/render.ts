// Markup for the hour under five routing rules: what each server keeps, how
// long it reads, and where ten messages of one conversation land.
// data.json comes from cache-aware-routing-experiments/figure_data.py.

import { count } from "#lib/format.ts";
import data from "./data.json" with { type: "json" };

export type Rule = keyof typeof data.rules;
export const RULES: [Rule, string][] = [
  ["longest", "the longest match"],
  ["turns", "each server in turn"],
  ["home2", "a home, by its first 2 blocks"],
  ["home8", "by its first 8"],
  ["home32", "by its first 32"],
];
export const START: Rule = "longest";
const ROOM = 5000;
/** The longest day of reading any rule gives one server sets the scale. */
const MOST = Math.max(...Object.values(data.rules).flatMap((r) => r.hours));
const LONGEST = Math.max(...data.sizes);
const pc = (x: number): string => `${+(x * 100).toFixed(1)}%`;

export const share = (rule: Rule): { kept: number; found: number } => {
  const r = data.rules[rule];
  return { kept: r.kept / data.pooled.kept, found: r.reuse / data.pooled.reuse };
};

export function meters(rule: Rule): string {
  const r = data.rules[rule];
  const s = share(rule);
  const one = (name: string, part: number, text: string, kind: string) =>
    `<div class="rh-meter"><b>${name}</b><span class="rh-track"><i class="${kind}" style="width:${pc(Math.min(1, part))}"></i></span><span>${text}</span></div>`;
  return (
    one("Kept", s.kept, `${count(r.kept)} different blocks of ${count(data.pooled.kept)}`, "rh-kept") +
    one("Reused", s.found, `${pc(r.reuse)} of all tokens, against ${pc(data.pooled.reuse)}`, "rh-reused")
  );
}

export function rows(rule: Rule): string {
  const r = data.rules[rule];
  return r.hours
    .map((hours, server) => {
      const cells = r.talk
        .map(([to, hit], m) => {
          if (to !== server) return "<i></i>";
          const size = data.sizes[m];
          const title = `Message ${m + 1}: ${count(size)} tokens, ${count(hit)} reused`;
          return `<i title="${title}"><u class="rh-computed" style="height:${pc((size - hit) / LONGEST)}"></u><u class="rh-reused" style="height:${pc(hit / LONGEST)}"></u></i>`;
        })
        .join("");
      return `<div class="rh-row"><span class="rh-name">${server + 1}</span>
<span class="rh-track" title="${count(r.cache[server])} of ${count(ROOM)} blocks"><i class="rh-kept" style="width:${pc(r.cache[server] / ROOM)}"></i></span>
<span class="rh-read"><span><i class="rh-computed" style="width:${pc(hours / MOST)}"></i></span><small>${hours ? hours.toFixed(hours > 1 ? 1 : 2) : "0"} h</small></span>
<span class="rh-talk">${cells}</span></div>`;
    })
    .join("");
}

export function summary(rule: Rule): string {
  const r = data.rules[rule];
  return `${pc(r.reuse)} of tokens reused, ${count(r.kept)} different blocks kept, busiest server read for ${Math.max(...r.hours).toFixed(2)} hours`;
}

export function render(): string {
  const radio = ([key, text]: [Rule, string]) =>
    `<label><input type="radio" name="route-hour-rule" value="${key}"${key === START ? " checked" : ""} disabled><span>${text}</span></label>`;
  return `<fieldset class="rh-rules"><legend>Send each prompt to</legend>${RULES.map(radio).join("")}</fieldset>
<p class="rh-against">Eight servers with room for ${count(ROOM)} blocks each, against one with room for ${count(data.pooled.kept)}</p>
<div data-part="meters">${meters(START)}</div>
<div class="rh-row rh-head"><span class="rh-name">Server</span><span>Cache at the end</span><span>Time spent reading</span><span>One conversation, ten messages</span></div>
<div data-part="rows">${rows(START)}</div>
<p class="rh-key"><span><i class="rh-reused"></i>reused</span> <span><i class="rh-computed"></i>computed</span></p>
<output class="sr-only" data-part="summary" aria-live="polite">${summary(START)}</output>`;
}
