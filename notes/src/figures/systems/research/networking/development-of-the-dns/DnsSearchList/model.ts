// Which names glibc sends to the resolver for the one that was typed: the
// search list, the ndots rule and the closing dot, as getaddrinfo() applies them.

import recorded from "../../../../../../../content/systems/research/networking/development-of-the-dns-experiments/search_hits.json" with { type: "json" };

export interface Machine { search: string[]; ndots: number }
/** "outside": a name on the Internet that this figure knows nothing about. */
export type Answer = "yes" | "no" | "outside";
export interface Asked { name: string; suffix: string; answer: Answer }

export const MACHINES: Record<string, Machine> = recorded.machines;
export const EXISTS: string[] = recorded.exists;
/** Names that only one of the two machines can see. */
const INSIDE: Record<string, RegExp> = { pod: /\.cluster\.local\.$/, laptop: /\.corp\.example\.com\.$/ };
export const TYPED = "www.example.com";

/** The names to try, in order: [as typed, suffix]. */
export function candidates(typed: string, { search, ndots }: Machine): [string, string][] {
  if (typed.endsWith(".")) return [[typed, ""]];
  const alone: [string, string] = [typed, "."];
  const longer = search.map((s): [string, string] => [typed, `.${s}.`]);
  return typed.split(".").length - 1 >= ndots ? [alone, ...longer] : [...longer, alone];
}

/** What the resolver of one machine says about a full name. */
export function answer(full: string, where: string): Answer {
  const name = full.toLowerCase();
  if (EXISTS.includes(name)) return Object.entries(INSIDE).some(([w, r]) => w !== where && r.test(name)) ? "no" : "yes";
  // example.com is known whole, .local is nobody's, and a single word is no host.
  return /\.example\.com\.$|\.local\.$|^[^.]+\.$/.test(name) ? "no" : "outside";
}

/** The queries up to the first name that exists, or may. Each stands for two: A and AAAA. */
export function lookup(typed: string, where: string, say = (full: string) => answer(full, where)): Asked[] {
  const out: Asked[] = [];
  for (const [name, suffix] of candidates(typed, MACHINES[where])) {
    const a = say(name + suffix);
    out.push({ name, suffix, answer: a });
    if (a !== "no") break;
  }
  return out;
}

/** Would getaddrinfo() take this for an address and ask nobody? */
export function isAddress(typed: string): boolean {
  const parts = typed.split(".");
  if (parts.length > 4 || !parts.every((p) => /^(0x[0-9a-f]+|0[0-7]*|[1-9]\d*)$/i.test(p))) return false;
  const n = parts.map((p) => (/^0[0-7]+$/.test(p) ? parseInt(p, 8) : Number(p)));
  return n.slice(0, -1).every((x) => x < 256) && n[n.length - 1] < 256 ** (5 - parts.length);
}

/** What keeps a typed text from being looked up at all, or null. */
export function refusal(typed: string): string | null {
  if (typed === "") return "Type a name.";
  if (isAddress(typed)) return "That is an address already, so nobody is asked.";
  if (/^localhost\.?$/i.test(typed)) return "This one is in the machine’s own /etc/hosts, so nobody is asked.";
  if (typed.length > 60 || !/^[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?(\.[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?)*\.?$/i.test(typed))
    return "That isn’t a host name.";
  return null;
}
