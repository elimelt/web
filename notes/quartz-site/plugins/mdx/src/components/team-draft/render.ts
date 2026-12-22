// Markup for the team-draft interleaving figure. The build merges the first
// user's popularity and item-kNN lists with the first coin draw, applies that
// user's later-liked books as clicks, and draws the credit and both tallies
// with the controls disabled; the client redraws from these functions.

import data from "../../../../../../content/ml/recommender-systems/bias-and-marketplace-effects-experiments/team-draft.json";
import { esc } from "../../shared/format";
import { credit, randomTally, redrawTally, teamDraft, coinFrom, type Draft, type Tally } from "./model";

export interface UserLists {
  user: number;
  pop: number[];
  knn: number[];
  held: number[];
  history: number[];
}

export const USERS = data.users as UserLists[];
const TITLES = data.titles as Record<string, string>;
export const title = (d: number) => TITLES[String(d)] ?? `book ${d + 1}`;

export const K = 10;
export const REDRAWS = 1000;
export const RANDOM_N = 4000;
export const CLICK_P = 0.3;
const REDRAW_BASE = 5000;

export interface State {
  u: number;
  draw: number;
  clicked: Set<number>;
  randomSeed: number;
}

export function initialState(): State {
  return { u: 0, draw: 1, clicked: laterLiked(0, 1), randomSeed: 1 };
}

export const lists = (s: State) => USERS[s.u];
export const draft = (s: State): Draft => teamDraft(lists(s).pop, lists(s).knn, coinFrom(s.draw), K);

/** The books the user rated 4 or 5 after the training period that appear in this draw's merged list. */
export function laterLiked(u: number, drawSeed: number): Set<number> {
  const L = USERS[u];
  const d = teamDraft(L.pop, L.knn, coinFrom(drawSeed), K);
  return new Set(d.list.filter((b) => L.held.includes(b)));
}

const TEAM_NAME = { A: "popularity", B: "item-kNN" };

export function listMarkup(s: State, d = draft(s)): string {
  const L = lists(s);
  const coinAt = new Map(d.first.map((f) => [f.at, f.team]));
  const rows = d.list.map((b, i) => {
    const t = d.team[i];
    const own = t === "A" ? L.pop : L.knn;
    const other = t === "A" ? L.knn : L.pop;
    const oi = other.indexOf(b);
    const coin = coinAt.get(i);
    const clicked = s.clicked.has(b);
    const later = L.held.includes(b);
    return (
      `<li class="team-draft-item${coin ? " team-draft-round" : ""}">` +
      `<span class="team-draft-coin">${coin ? `coin: ${coin === "A" ? "P" : "K"} first` : ""}</span>` +
      `<button type="button" class="team-draft-row team-draft-team${t}" name="doc" value="${b}" aria-pressed="${clicked}" disabled>` +
      `<span class="team-draft-pos">${i + 1}</span>` +
      `<span class="team-draft-title">${esc(title(b))}</span>` +
      `<span class="team-draft-chip">${later ? `<span class="team-draft-later">liked later</span> ` : ""}${t === "A" ? "P" : "K"}${own.indexOf(b) + 1}${oi >= 0 ? `<span class="team-draft-also"> · ${t === "A" ? "K" : "P"}${oi + 1}</span>` : ""}</span>` +
      `</button></li>`
    );
  });
  return `<ol class="team-draft-list" aria-label="Interleaved results; press a result to click it">${rows.join("")}</ol>`;
}

export function creditMarkup(s: State, d = draft(s)): string {
  const c = credit(d, s.clicked);
  const verdict =
    c.A + c.B === 0 ? "No clicks on the shown results: no preference." : c.winner === "tie" ? "A tie: no preference for this impression." : `${TEAM_NAME[c.winner]} is preferred for this impression.`;
  return `<p class="team-draft-credit"><span class="team-draft-ca">Popularity <b>${c.A}</b></span><span class="team-draft-cb">item-kNN <b>${c.B}</b></span></p><p class="team-draft-verdict">${verdict}</p>`;
}

const pct = (v: number, n: number) => `${((100 * v) / n).toFixed(1)}%`;

export function bar(t: Tally, label: string): string {
  const seg = (cls: string, v: number, name: string) =>
    v ? `<span class="team-draft-seg ${cls}" style="width:${((100 * v) / t.n).toFixed(2)}%" title="${name} ${pct(v, t.n)}"></span>` : "";
  return (
    `<div class="team-draft-tally"><p class="team-draft-tlabel">${label}</p>` +
    `<div class="team-draft-bar" role="img" aria-label="popularity preferred ${pct(t.A, t.n)}, tie ${pct(t.tie, t.n)}, item-kNN preferred ${pct(t.B, t.n)}">${seg("team-draft-sa", t.A, "popularity")}${seg("team-draft-st", t.tie, "tie")}${seg("team-draft-sb", t.B, "item-kNN")}</div>` +
    `<p class="team-draft-tnums"><span class="team-draft-ca">P ${pct(t.A, t.n)}</span><span>tie ${pct(t.tie, t.n)}</span><span class="team-draft-cb">K ${pct(t.B, t.n)}</span>${Number.isNaN(t.shareA) ? "" : `<span class="team-draft-share">P's share of credit ${(100 * t.shareA).toFixed(1)}%</span>`}</p></div>`
  );
}

export function talliesMarkup(s: State): string {
  const L = lists(s);
  const same = redrawTally(L.pop, L.knn, s.clicked, REDRAWS, REDRAW_BASE, K);
  const rnd = randomTally(L.pop, L.knn, RANDOM_N, CLICK_P, s.randomSeed, K);
  return (
    bar(same, `These clicks under ${REDRAWS.toLocaleString("en-US")} fresh coin draws`) +
    bar(rnd, `${RANDOM_N.toLocaleString("en-US")} impressions, each position clicked at random with probability ${CLICK_P} (run ${s.randomSeed})`)
  );
}

export function userMarkup(s: State): string {
  const L = lists(s);
  return `Liked most recently: ${L.history.map((b) => `<i>${esc(title(b))}</i>`).join(", ")}.`;
}

export function render(): string {
  const s = initialState();
  const d = draft(s);
  const options = USERS.map((u, i) => `<option value="${i}"${i === s.u ? " selected" : ""}>User ${u.user}</option>`).join("");
  return [
    `<figure class="team-draft">`,
    `<div class="team-draft-top"><label class="team-draft-field">Query <select name="user" disabled>${options}</select></label>`,
    `<span class="team-draft-hist" data-part="user">${userMarkup(s)}</span></div>`,
    `<div class="team-draft-layout">`,
    `<div class="team-draft-left"><div data-part="list">${listMarkup(s, d)}</div>`,
    `<div class="team-draft-tools"><button type="button" name="redraw" disabled>Redraw coins</button><button type="button" name="clear" disabled>Clear clicks</button><button type="button" name="replay" disabled>Click books liked later</button></div></div>`,
    `<div class="team-draft-right"><div data-part="credit" aria-live="polite">${creditMarkup(s, d)}</div>`,
    `<div data-part="tallies">${talliesMarkup(s)}</div>`,
    `<button type="button" name="random" disabled>Another random-click run</button></div>`,
    `</div>`,
    `<figcaption>P: popularity (books by number of ratings of 4 or 5); K: item-kNN (summed cosine similarity to the user's liked books). Both rank goodbooks-10k books the user has not rated, trained on all but each user's last 10 liked books; "liked later" marks those held-out books. P3 · K1 means the book is third for popularity and first for item-kNN; the letter first is the team that drafted it. Clicks are the reader's, or the held-out likes; the random runs are simulations.</figcaption>`,
    `</figure>`,
  ].join("");
}
