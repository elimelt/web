// Markup for the comparator and TreeSet figure. The build renders the
// starting hand, already added to all three collections under the starting
// chain, with the controls disabled; the client redraws the same parts from
// these functions after every click.

import { esc } from "../../shared/format";
import {
  cardText,
  cardWords,
  hashSet,
  inconsistentPair,
  isRed,
  sameCard,
  javaExpr,
  sortedList,
  START_CHAIN,
  START_HAND,
  treeSet,
  type Card,
  type Chain,
  type KeyName,
} from "./model";

export interface State {
  hand: Card[];
  chain: Chain;
  /** Indices into hand, in the order the cards were added. */
  seq: number[];
}

export const initialState = (): State => ({ hand: START_HAND.map((c) => ({ ...c })), chain: START_CHAIN.map((k) => ({ ...k })), seq: START_HAND.map((_, i) => i) });

const P = "comparator-treeset";

const chip = (c: Card, extra = "") =>
  `<span class="${P}-card ${isRed(c) ? `${P}-red` : `${P}-black`}${extra}" aria-label="${esc(cardWords(c))}">${esc(cardText(c))}</span>`;

export function handHtml(s: State, disabled = true): string {
  const counts = s.hand.map((_, i) => s.seq.filter((j) => j === i).length);
  return s.hand
    .map((c, i) => {
      const n = counts[i];
      const label = `Add the ${cardWords(c)} to all three collections${n ? `; added ${n} time${n > 1 ? "s" : ""} so far` : ""}`;
      return `<button type="button" class="${P}-handcard ${isRed(c) ? `${P}-red` : `${P}-black`}" data-added="${n > 0}" name="add" value="${i}" aria-label="${esc(label)}"${disabled ? " disabled" : ""}>${esc(cardText(c))}${n > 1 ? `<span class="${P}-count" aria-hidden="true">×${n}</span>` : ""}</button>`;
    })
    .join("");
}

const KEY_LABEL: Record<KeyName, string> = { rank: "rank", suit: "suit" };

export function chainHtml(s: State, disabled = true): string {
  const d = disabled ? " disabled" : "";
  const parts: string[] = [];
  s.chain.forEach((k, i) => {
    if (i > 0)
      parts.push(
        `<button type="button" class="${P}-swap" name="swap" aria-label="Swap the order of the two keys"${d}>then ⇄</button>`,
      );
    const dir = k.reversed ? "descending" : "ascending";
    parts.push(
      `<span class="${P}-key"><button type="button" class="${P}-keyname" name="toggle" value="${i}" aria-label="${esc(`Key ${i + 1}: ${KEY_LABEL[k.key]}, ${dir}. Press to reverse it`)}"${d}>${KEY_LABEL[k.key]} <span aria-hidden="true">${k.reversed ? "↓" : "↑"}</span></button><button type="button" class="${P}-remove" name="remove" value="${i}" aria-label="${esc(`Remove the ${k.key} key`)}"${d}>×</button></span>`,
    );
  });
  if (!s.chain.length) parts.push(`<span class="${P}-empty">no keys: every pair compares as 0</span>`);
  for (const key of ["rank", "suit"] as KeyName[])
    if (!s.chain.some((k) => k.key === key))
      parts.push(`<button type="button" class="${P}-addkey" name="addkey" value="${key}" aria-label="Add ${key} as the next key"${d}>+ ${key}</button>`);
  return parts.join("");
}

export function codeHtml(s: State): string {
  return `<code>Comparator&lt;Card&gt; order =\n    ${esc(javaExpr(s.chain))};</code>`;
}

export function warnHtml(s: State): string {
  const seq = s.seq.map((i) => s.hand[i]);
  const tree = treeSet(s.chain, seq);
  const hash = hashSet(seq);
  const foreign = tree.dropped.find((d) => !d.same);
  const pair = inconsistentPair(s.chain);
  if (!pair)
    return `<p class="${P}-ok" data-consistent="true">The chain separates every pair of distinct cards, so compare is consistent with equals and the TreeSet holds the same cards as the HashSet.</p>`;
  const sizes = `The TreeSet holds ${tree.kept.length} card${tree.kept.length === 1 ? "" : "s"} and the HashSet ${hash.length}.`;
  if (foreign)
    return `<p class="${P}-bad" data-consistent="false"><strong>compare is inconsistent with equals.</strong> <code>add(${esc(cardText(foreign.card))})</code> returned false because <code>compare(${esc(cardText(foreign.card))}, ${esc(cardText(foreign.against))}) == 0</code>, though the two cards are not equal. ${sizes}</p>`;
  return `<p class="${P}-bad" data-consistent="false"><strong>compare is inconsistent with equals:</strong> <code>compare(${esc(cardText(pair[0]))}, ${esc(cardText(pair[1]))}) == 0</code>. No two cards added so far fall in one such class, so nothing has been lost yet. ${sizes}</p>`;
}

export function boxesHtml(s: State): string {
  const seq = s.seq.map((i) => s.hand[i]);
  const hash = hashSet(seq);
  const tree = treeSet(s.chain, seq);
  const list = sortedList(s.chain, seq);
  const box = (title: string, note: string, n: number, body: string, extra = "") =>
    `<section class="${P}-box"><h4 class="${P}-boxtitle"><code>${title}</code> <span class="${P}-size">size ${n}</span></h4><div class="${P}-chips">${body || `<span class="${P}-none">empty</span>`}</div><p class="${P}-note">${note}</p>${extra}</section>`;
  const drops = tree.dropped.length
    ? `<ul class="${P}-drops">${tree.dropped
        .map(
          (d) =>
            `<li${d.same ? "" : ` class="${P}-lost"`}><code>add(${esc(cardText(d.card))})</code> false: ${d.same ? "equal card present" : `compares as 0 to ${esc(cardText(d.against))}`}</li>`,
        )
        .join("")}</ul>`
    : "";
  return [
    box("HashSet", "equals and hashCode; iteration order unspecified (shown in insertion order)", hash.length, hash.map((c) => chip(c, tree.kept.some((k) => sameCard(k, c)) ? "" : ` ${P}-marked`)).join("")),
    box("TreeSet", "compare only; one card per class the comparator calls equal", tree.kept.length, tree.kept.map((c) => chip(c)).join(""), drops),
    box("ArrayList", "keeps every add; after <code>list.sort(order)</code>, a stable sort, ties stay in insertion order", list.length, list.map((c) => chip(c)).join("")),
  ].join("");
}

const CAPTION =
  "Cards are instances of <code>record Card(Suit suit, int rank)</code>, whose generated equals compares both components. Click a card in the hand to add a new instance of it to all three collections, and edit the comparator chain to change the TreeSet and the sort. The collections are computed with Java's rules in the browser and were checked against OpenJDK 21 on 200 random hands and chains. Marked cards in the HashSet are the ones the TreeSet lost.";

export function render(): string {
  const s = initialState();
  return [
    `<figure class="${P}">`,
    `<div class="${P}-row"><span class="${P}-label">Hand</span><div class="${P}-hand" data-part="hand">${handHtml(s)}</div><div class="${P}-handctl"><button type="button" name="all" disabled>Add all</button><button type="button" name="clear" disabled>Clear</button><button type="button" name="deal" disabled>New hand</button></div></div>`,
    `<div class="${P}-row"><span class="${P}-label">Comparator</span><div class="${P}-chain" data-part="chain">${chainHtml(s)}</div></div>`,
    `<pre class="${P}-code" data-part="code">${codeHtml(s)}</pre>`,
    `<div class="${P}-warn" data-part="warn" aria-live="polite">${warnHtml(s)}</div>`,
    `<div class="${P}-boxes" data-part="boxes">${boxesHtml(s)}</div>`,
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}
