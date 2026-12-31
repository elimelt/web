// Precision of a detector from four rates, with published detectors to start from.

export interface Rates {
  /** Events per day. */
  events: number;
  /** Fraction of events that belong to an intrusion. */
  base: number;
  recall: number;
  /** Fraction of the other events that are flagged. */
  fpr: number;
}
export interface Case extends Rates { id: string; name: string; label: string; source: string }

/** Hopper (USENIX Security 2021), table 5: 396 days, 309 of 327 attacks, 3,560 false positives. */
const HOPPER = { days: 396, logins: 2_941_173, attacks: 327, found: 309, false: 3_560 };
/** Ho et al. (USENIX Security 2017): 1,232 days, 17 of 19 campaigns, 0.004% of a median 263,086 emails a day. */
const MAIL = { days: 1_232, emails: 263_086, campaigns: 19, found: 17, fpr: 0.00004 };

const hopper = {
  events: HOPPER.logins / HOPPER.days,
  recall: HOPPER.found / HOPPER.attacks,
  fpr: HOPPER.false / (HOPPER.logins - HOPPER.attacks),
};

export const CASES: Case[] = [
  { id: "axelsson", name: "Axelsson’s site", label: "Axelsson", source: "Axelsson’s example of 2000: a million log records a day, 20 of them from intrusions.", events: 1e6, base: 2e-5, recall: 1, fpr: 1e-5 },
  { id: "hopper-test", name: "Hopper, with simulated attacks", label: "Hopper, test", source: "Hopper’s evaluation: 327 attacks, 326 of them simulated, among 2.94 million logins in 396 days.", ...hopper, base: HOPPER.attacks / HOPPER.logins },
  { id: "hopper-real", name: "Hopper, red team’s attack only", label: "Hopper, 1 attack", source: "The same logins with the one attack that was carried out, by a red team.", ...hopper, base: 1 / HOPPER.logins },
  { id: "mail", name: "Spear phishing at LBNL", label: "Spear phishing", source: "A detector of spear phishing at Lawrence Berkeley National Laboratory: 19 campaigns in 1,232 days, with a median of 263,086 emails a day.", events: MAIL.emails, base: MAIL.campaigns / (MAIL.days * MAIL.emails), recall: MAIL.found / MAIL.campaigns, fpr: MAIL.fpr },
];

export const START = CASES[0];

export interface Outcome { found: number; missed: number; false: number; precision: number }

/** Alerts per day, and the share of them that are correct. */
export function outcome(r: Rates): Outcome {
  const found = r.events * r.base * r.recall;
  const wrong = r.events * (1 - r.base) * r.fpr;
  return { found, missed: r.events * r.base - found, false: wrong, precision: found / (found + wrong) };
}

/** The false positive rate at which a detector has this precision. */
export const fprFor = (precision: number, base: number, recall: number): number =>
  (recall * base * (1 - precision)) / (precision * (1 - base));

/** Ends of the sliders, as powers of ten; recall is linear. */
export const RANGE = { events: [2, 7], base: [-8, -1], fpr: [-7, -1], recall: [0.05, 1] } as const;

/** "axelsson" is a published case, "axelsson fpr=0.001" the same with one rate changed. */
export function parse(text: string): Rates | null {
  const [id, ...changes] = text.split(" ");
  const from = CASES.find((c) => c.id === id);
  if (!from) return null;
  const r: Rates = { events: from.events, base: from.base, recall: from.recall, fpr: from.fpr };
  for (const change of changes) {
    const [key, value] = change.split("=");
    if (!(key in r) || !(Number(value) > 0)) return null;
    r[key as keyof Rates] = Number(value);
  }
  return r;
}

export const same = (a: Rates, b: Rates): boolean => a.events === b.events && a.base === b.base && a.recall === b.recall && a.fpr === b.fpr;
