// Markup for one interleaved page: a real reader's popularity list (the old
// ranker) and item neighbours (the new one), from team_draft_data.py.

import { esc } from "#lib/format.ts";
import data from "../../../../../../content/ml/recommender-systems/bias-and-marketplace-effects-experiments/team-draft.json" with { type: "json" };
import { random } from "../ship-it/model.ts";
import { draft, votes, type Slot, type Team } from "./model.ts";

const reader = data.users[0];
const titles = data.titles as Record<string, string>;
export const rankings: Record<Team, number[]> = { old: reader.pop, new: reader.knn };
/** Books this reader went on to like, hidden from both rankers. */
export const liked = new Set(reader.held);
export const SIZE = 10;

export const pageFor = (toss: number): Slot[] => {
  const rand = random(toss);
  return draft(rankings, SIZE, () => rand() < 0.5);
};
export const firstClicks = (): Set<number> => new Set(pageFor(1).map((s) => s.item).filter((x) => liked.has(x)));

/** "Turn Coat (The Dresden Files, #11)" as a title and a series. */
const name = (item: number): string => {
  const [, title, series] = titles[String(item)].match(/^(.*?)\s*(?:\((.*)\))?$/)!;
  return `${esc(title)}${series ? ` <small>${esc(series.replace(/\s+/g, " ").replace(", #", " "))}</small>` : ""}`;
};

const place = (team: Team, item: number): string => {
  const i = rankings[team].indexOf(item);
  return i < 0 ? "" : `${team} ${i + 1}`;
};

export function listHtml(page: Slot[], clicked: Set<number>): string {
  return page
    .map(({ item, team }) => {
      const other: Team = team === "old" ? "new" : "old";
      const also = place(other, item);
      return `<li><button type="button" class="op-${team}" value="${item}" aria-pressed="${clicked.has(item)}" disabled><span class="op-title">${name(item)}</span><span class="op-by"><b>${place(team, item)}</b>${also ? `, ${also}` : ""}</span></button></li>`;
    })
    .join("");
}

export function voteHtml(page: Slot[], clicked: Set<number>): string {
  const v = votes(page, clicked);
  const says = v.old === v.new ? "No preference." : `This page votes for the ${v.new > v.old ? "new" : "old"} ranker.`;
  return `<span>Clicks: <b class="op-c-old">old ${v.old}</b>, <b class="op-c-new">new ${v.new}</b>.</span> ${says}`;
}

export function render(): string {
  const page = pageFor(1);
  const clicked = firstClicks();
  return `<p class="op-key"><span class="op-c-old">Brought by the old ranker</span> or <span class="op-c-new">by the new one</span>; “old 3” is third in the old ranking.</p>
<ol class="op-list" data-part="list">${listHtml(page, clicked)}</ol>
<div class="op-foot"><p data-part="vote" aria-live="polite">${voteHtml(page, clicked)}</p><button type="button" name="toss" disabled>Toss the coins again</button></div>`;
}
