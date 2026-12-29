// Clark's seven goals in their order, the goal that he puts above them, and
// five decisions on which the goals disagree. The section numbers say where in
// the paper a goal speaks for an option. The rule is ours: the highest goal
// that prefers one of the two options decides.

export const GOALS = ["survive", "kinds", "variety", "manage", "cost", "attach", "account"] as const;
export type Goal = (typeof GOALS)[number];
export type Ranked = Goal | "join";

export const TEXT: Record<Ranked, string> = {
  join: "Join the networks that already exist",
  survive: "Survive the loss of networks and gateways",
  kinds: "Carry different kinds of traffic",
  variety: "Run over any kind of network",
  manage: "Let many organizations run it",
  cost: "Cost little",
  attach: "Make a host easy to attach",
  account: "Account for what is used",
};

export interface Option {
  answer: string;
  /** Goal and the sections of the paper that say so. */
  by: Partial<Record<Ranked, string>>;
}

export interface Decision {
  id: string;
  question: string;
  /** As built, then the other way. */
  options: [Option, Option];
}

export const DECISIONS: Decision[] = [
  {
    id: "memory",
    question: "Who remembers a connection?",
    options: [
      { answer: "the two hosts", by: { survive: "4" } },
      { answer: "the gateways, with copies", by: { attach: "7" } },
    ],
  },
  {
    id: "promise",
    question: "What does each network owe a packet?",
    options: [
      { answer: "a fair try", by: { kinds: "5", variety: "6" } },
      { answer: "delivery, after repairs", by: { cost: "6" } },
    ],
  },
  {
    id: "fit",
    question: "Which network is it tuned for?",
    options: [
      { answer: "none", by: { variety: "3, 6" } },
      { answer: "one kind", by: { cost: "3, 6" } },
    ],
  },
  {
    id: "unit",
    question: "What does a gateway see?",
    options: [
      { answer: "single packets", by: { survive: "9" } },
      { answer: "whole conversations", by: { manage: "11", account: "11" } },
    ],
  },
  {
    id: "report",
    question: "Who says that a network is down?",
    options: [
      { answer: "gateways find out", by: { join: "4" } },
      { answer: "the network, at once", by: { survive: "4" } },
    ],
  },
];

export interface Settled {
  decision: Decision;
  answer: string;
  asBuilt: boolean;
  by: Ranked;
  /** The goals that wanted the other option. */
  against: Ranked[];
}

export function settle(order: readonly Goal[], d: Decision): Settled {
  const all: Ranked[] = ["join", ...order];
  const by = all.find((g) => g in d.options[0].by !== g in d.options[1].by)!;
  const i = by in d.options[0].by ? 0 : 1;
  return { decision: d, answer: d.options[i].answer, asBuilt: i === 0, by, against: Object.keys(d.options[1 - i].by) as Ranked[] };
}

export const settleAll = (order: readonly Goal[]): Settled[] => DECISIONS.map((d) => settle(order, d));

export const toTop = (order: readonly Goal[], g: Goal): Goal[] => [g, ...order.filter((x) => x !== g)];
