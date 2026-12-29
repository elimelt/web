// Which names glibc sends to the resolver for the one that was typed: the
// search list, the ndots rule and the closing dot, as getaddrinfo() applies them.

import recorded from "../../../../../../../content/systems/research/networking/development-of-the-dns-experiments/search_hits.json" with { type: "json" };

export interface Machine { search: string[]; ndots: number }
export interface Asked { name: string; suffix: string; yes: boolean }

export const MACHINES: Record<string, Machine> = recorded.machines;
export const EXISTS: string[] = recorded.exists;
export const TYPED = "www.example.com";

/** The names to try, in order: [as typed, suffix]. */
export function candidates(typed: string, { search, ndots }: Machine): [string, string][] {
  if (typed.endsWith(".")) return [[typed, ""]];
  const alone: [string, string] = [typed, "."];
  const longer = search.map((s): [string, string] => [typed, `.${s}.`]);
  return typed.split(".").length - 1 >= ndots ? [alone, ...longer] : [...longer, alone];
}

/** The queries up to the first yes. Each stands for two: A and AAAA. */
export function lookup(typed: string, machine: Machine): Asked[] {
  const out: Asked[] = [];
  for (const [name, suffix] of candidates(typed, machine)) {
    const yes = EXISTS.includes((name + suffix).toLowerCase());
    out.push({ name, suffix, yes });
    if (yes) break;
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
