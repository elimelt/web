// Clark's seven goals in their order, the goal that he puts above them, and
// five decisions on which the goals disagree. Beside a goal stands what it gains
// from an option, and in which section of the paper. The rule is ours: the
// highest goal that prefers one of the two options decides.

export const GOALS = ["survive", "kinds", "variety", "manage", "cost", "attach", "account"] as const;
export type Goal = (typeof GOALS)[number];
export type Ranked = Goal | "join";

export const TEXT: Record<Ranked, string> = {
  join: "Join the networks that already exist",
  survive: "Survive the loss of networks and gateways",
  kinds: "Carry different kinds of traffic",
  variety: "Run over any kind of network",
  manage: "Let many organizations manage its resources",
  cost: "Be cost effective",
  attach: "Make a host easy to attach",
  account: "Account for what is used",
};

export interface Option {
  answer: string;
  /** What each goal gains from it, and the sections of the paper that say so. */
  by: Partial<Record<Ranked, { why: string; at: string }>>;
}

export interface Decision {
  id: string;
  /** For the line that lists what changed. */
  short: string;
  question: string;
  /** As built, then the other way. */
  options: [Option, Option];
}

export const DECISIONS: Decision[] = [
  {
    id: "memory",
    short: "where connection state is kept",
    question: "Where is connection state kept?",
    options: [
      { answer: "in the two hosts", by: { survive: { why: "any gateway can fail", at: "4" } } },
      { answer: "in the gateways", by: { attach: { why: "a host needs less software", at: "7" } } },
    ],
  },
  {
    id: "promise",
    short: "how reliably a network delivers",
    question: "What must a network do for a packet?",
    options: [
      {
        answer: "deliver it most of the time",
        by: { kinds: { why: "speech can’t wait for retransmissions", at: "5" }, variety: { why: "every network can do this", at: "6" } },
      },
      { answer: "deliver it reliably", by: { cost: { why: "no packet is resent from the sender", at: "7" } } },
    ],
  },
  {
    id: "fit",
    short: "which networks it suits",
    question: "Which networks does the design suit?",
    options: [
      { answer: "any kind, optimized for none", by: { variety: { why: "no kind is excluded", at: "3, 6" } } },
      { answer: "one kind, optimized for it", by: { cost: { why: "no overhead for the others", at: "3, 7" } } },
    ],
  },
  {
    id: "unit",
    short: "what a gateway handles",
    question: "What does a gateway handle?",
    options: [
      { answer: "single packets", by: { survive: { why: "it has no state to lose", at: "4, 9" } } },
      {
        answer: "whole conversations",
        by: { manage: { why: "each can be given a share of the resources", at: "11" }, account: { why: "each can be counted", at: "11" } },
      },
    ],
  },
  {
    id: "report",
    short: "how a failure is noticed",
    question: "How does a gateway learn that a network is down?",
    options: [
      { answer: "it detects this itself", by: { join: { why: "existing networks may not report it", at: "4" } } },
      { answer: "the network reports it", by: { survive: { why: "another path is found sooner", at: "4" } } },
    ],
  },
];

export interface Settled {
  decision: Decision;
  answer: string;
  asBuilt: boolean;
  by: Ranked;
  /** What that goal gains. */
  why: string;
  /** The goals that wanted the other option. */
  against: Ranked[];
}

export function settle(order: readonly Goal[], d: Decision): Settled {
  const all: Ranked[] = ["join", ...order];
  const by = all.find((g) => g in d.options[0].by !== g in d.options[1].by)!;
  const i = by in d.options[0].by ? 0 : 1;
  return { decision: d, answer: d.options[i].answer, asBuilt: i === 0, by, why: d.options[i].by[by]!.why, against: Object.keys(d.options[1 - i].by) as Ranked[] };
}

export const settleAll = (order: readonly Goal[]): Settled[] => DECISIONS.map((d) => settle(order, d));

export const toTop = (order: readonly Goal[], g: Goal): Goal[] => [g, ...order.filter((x) => x !== g)];

/** The order for a commercial network: the first and the last goal exchanged. */
export const BUSINESS: Goal[] = [GOALS[6], ...GOALS.slice(1, 6), GOALS[0]];

/** "clark", "business", "reverse", or a goal to put first in Clark's order. */
export function named(state: string): Goal[] {
  if (state === "clark") return [...GOALS];
  if (state === "business") return [...BUSINESS];
  if (state === "reverse") return [...GOALS].reverse();
  return toTop(GOALS, state as Goal);
}
