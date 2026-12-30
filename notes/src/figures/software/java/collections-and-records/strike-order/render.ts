// The program with its strikable lines, and its four results.

import { pip } from "../draw.ts";
import { SUITS, contains, hashSet, sorted, treeSet, type Card, type Key } from "./model.ts";

export interface State {
  /** Which cards of HAND are struck out. */
  struck: boolean[];
  /** Whether the second key is in force. */
  suit: boolean;
}

export const HAND: Card[] = [{ suit: 3, rank: 2 }, { suit: 0, rank: 2 }, { suit: 2, rank: 9 }, { suit: 3, rank: 2 }];
export const PROBE: Card = { suit: 2, rank: 2 };
export const start = (): State => ({ struck: HAND.map(() => false), suit: true });

const words = (c: Card): string => `${c.rank} of ${SUITS[c.suit].toLowerCase()}`;
const glyph = (c: Card): string => `${c.rank}${pip("♥♦♣♠"[c.suit])}`;
const chip = (c: Card): string => `<span class="so-card${c.suit < 2 ? " so-red" : ""}" role="img" aria-label="${words(c)}">${glyph(c)}</span>`;

/** The program as lines; those that can be struck carry a name. */
export function lines(s: State): { text: string; tail?: string; press?: string; struck?: boolean }[] {
  const last = s.struck.lastIndexOf(false);
  return [
    { text: last < 0 ? "var hand = List.<Card>of(" : "var hand = List.of(" },
    ...HAND.map((c, i) => ({
      text: `  new Card(${SUITS[c.suit]}, ${c.rank})`,
      tail: `${!s.struck[i] && i < last ? "," : ""}${i === HAND.length - 1 ? ");" : ""}`,
      press: String(i),
      struck: s.struck[i],
    })),
    { text: "" },
    { text: "var order = Comparator" },
    { text: "  .comparingInt(Card::rank)" },
    { text: "  .thenComparing(Card::suit)", tail: ";", press: "suit", struck: !s.suit },
    { text: "" },
    { text: "var tree = new TreeSet<>(order);" },
    { text: "tree.addAll(hand);" },
  ];
}

const esc = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function program(s: State, disabled = false): string {
  return lines(s).map((l) => {
    if (l.press === undefined) return `<span class="so-line">${esc(l.text) || " "}</span>`;
    const body = l.text.trimStart();
    return `<span class="so-line">  <button type="button" data-press="${l.press}" aria-pressed="${!l.struck}" aria-label="${esc(body)}${l.struck ? ", struck out" : ""}"${disabled ? " disabled" : ""}>${esc(body)}</button>${l.tail}</span>`;
  }).join("");
}

export function results(s: State): string {
  const keys: Key[] = s.suit ? [{ key: "rank" }, { key: "suit" }] : [{ key: "rank" }];
  const hand = HAND.filter((_, i) => !s.struck[i]);
  const tree = treeSet(keys, hand);
  const row = (code: string, value: string) => `<dt><code>${esc(code)}</code></dt><dd>${value}</dd>`;
  const cards = (list: Card[]) => list.map((c) => chip(c)).join("") || "empty";
  const away = tree.refused.map((r) => `<span class="so-away">${chip(r.card)} refused, ties with <span role="img" aria-label="${words(r.by)}">${glyph(r.by)}</span></span>`).join("");
  return row("new HashSet<>(hand)", cards(hashSet(hand))) +
    row("tree", cards(tree.kept) + away) +
    row("hand.stream().sorted(order)", cards(sorted(keys, hand))) +
    row("tree.contains(new Card(CLUBS, 2))", `<b class="so-bool">${contains(keys, tree.kept, PROBE)}</b>`);
}

export function render(): string {
  return `<div class="so-program" data-part="program">${program(start(), true)}</div>
<dl class="so-results" data-part="results" aria-live="polite">${results(start())}</dl>
<p class="so-key">Press an underlined line to strike it out, and again to bring it back.</p>`;
}
