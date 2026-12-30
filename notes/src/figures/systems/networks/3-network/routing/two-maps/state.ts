// What the figure can be asked to show, and the words for it.
import { ABILENE, CHI_NYC, DEST, LINKS, NAMES, WAS_NYC, play, type Fate, type Moment, type Rule, type Story } from "./model.ts";

export interface State {
  /** Links toggled so far, in order; the last one is the change on show. */
  toggles: number[];
  rule: Rule;
  t: number;
}

/** No history runs longer (checked for every sequence of up to three toggles). */
export const LAST = 14;
// Poisoned reverse is left out: up to three changes it draws the same pictures
// as split horizon (a test holds it to that).
export const RULES: { rule: Rule; words: string }[] = [
  { rule: "none", words: "off" },
  { rule: "split", words: "on" },
];

export const OPENING: State = { toggles: [CHI_NYC, WAS_NYC], rule: "none", t: 12 };

/** "cut=12.13 rule=split t=3"; what is left out stays as it is, except that a new cut starts at 0. */
export function parse(text: string, now: State): State {
  const next = { ...now };
  for (const [, key, value] of text.matchAll(/(\w+)=(\S+)/g)) {
    if (key === "cut") {
      next.toggles = value.split(".").map(Number).filter((i) => i in LINKS);
      next.t = 0;
    }
    if (key === "rule" && RULES.some((r) => r.rule === value)) next.rule = value as Rule;
    if (key === "t") next.t = clamp(Number(value));
  }
  return next.toggles.length ? next : now;
}

export const clamp = (t: number): number => Math.max(0, Math.min(LAST, Math.round(t) || 0));

export const story = (s: State): Story => play(ABILENE, s.toggles, s.rule);
export const at = (moments: Moment[], t: number): Moment => moments[Math.min(t, moments.length - 1)];

export const linkName = (i: number): string => LINKS[i].map((v) => NAMES[v]).join(" – ");

/** What happened at round 0, in words that hold at every later round. */
export function event(s: Story): string {
  const others = s.down.filter((i) => i !== s.link);
  const what = `Last change: ${linkName(s.link)} ${s.down.includes(s.link) ? "cut" : "repaired"}.`;
  if (!others.length) return what;
  return `${what} Cut before that: ${others.length > 2 ? `${others.length} other links` : others.map(linkName).join(", ")}.`;
}

const WORDS: [Fate, string, string][] = [
  ["arrives", "reaches", "reach"],
  ["loops", "forwards into a loop", "forward into a loop"],
  ["dropped", "forwards towards a router without a route", "forward towards a router without a route"],
  ["no route", "has no route", "have no route"],
];

/** "9 routers reach New York, 1 forwards into a loop" */
function verdict(m: Moment): string {
  const parts: string[] = [];
  for (const [fate, one, many] of WORDS) {
    const n = m.fate.filter((f, v) => f === fate && v !== DEST).length;
    if (!n) continue;
    const noun = parts.length ? "" : n === 1 ? " router" : " routers";
    parts.push(`${n}${noun} ${n === 1 ? one : many}${fate === "arrives" ? " New York" : ""}`);
  }
  return parts.join(", ");
}

export function readout(s: State, st: Story): { vector: string; flood: string } {
  const v = Math.min(s.t, st.vector.length - 1);
  const f = Math.min(s.t, st.flood.length - 1);
  // The number is the one marked in the table, also after the last change.
  const when = (n: number) => (s.t > n ? `${s.t}, settled since ${n}` : String(n));
  return {
    vector: `Round ${when(v)}: ${verdict(st.vector[v])}.`,
    flood: `Step ${when(f)}: ${verdict(st.flood[f])}.`,
  };
}
