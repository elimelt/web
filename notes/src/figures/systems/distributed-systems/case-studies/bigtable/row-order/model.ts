// The same pages kept in two orders: by address as written, and with the host
// turned around. Each order is cut into eight tablets of equal bytes.

import { CELLS, ROWS, TABLETS, address } from "../webtable/table.ts";

export interface Place {
  /** Position in the table, 0 to 1 by bytes. */
  x: number;
  tablet: number;
}

const bytes = new Map<string, number>();
for (const c of CELLS) bytes.set(c.row, (bytes.get(c.row) ?? 0) + c.bytes);
const total = [...bytes.values()].reduce((a, b) => a + b);

function places(name: (row: string) => string): Map<string, Place> {
  const sorted = ROWS.map((row) => ({ row, key: name(row) })).sort((a, b) => (a.key < b.key ? -1 : 1));
  const out = new Map<string, Place>();
  let sum = 0;
  for (const { row } of sorted) {
    const x = sum / total;
    out.set(row, { x, tablet: Math.floor(x * TABLETS) });
    sum += bytes.get(row)!;
  }
  return out;
}

export const WRITTEN = places(address);
export const TURNED = places((row) => row);

/** "https://www.MIT.edu/x" is taken as www.mit.edu. */
export const domainOf = (typed: string): string =>
  typed
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/^\.+|\.+$/g, "");

/** Rows of every page at a domain or below it. */
export function pagesAt(domain: string): string[] {
  if (!domain) return [];
  const p = domain.split(".").reverse().join(".");
  return ROWS.filter((r) => r.startsWith(`${p}.`) || r.startsWith(`${p}/`));
}

export interface Outcome {
  domain: string;
  pages: string[];
  written: Place[];
  turned: Place[];
}

export function look(typed: string): Outcome {
  const domain = domainOf(typed);
  const pages = pagesAt(domain);
  return { domain, pages, written: pages.map((r) => WRITTEN.get(r)!), turned: pages.map((r) => TURNED.get(r)!) };
}

export const tabletsOf = (p: readonly Place[]): Set<number> => new Set(p.map((q) => q.tablet));

/** Domains with several hosts, for the input's suggestions. */
export const DOMAINS = ["mit.edu", "apache.org", "stanford.edu", "google.com", "cmu.edu", "github.io", "washington.edu", "kernel.org", "acm.org", "ac.uk", "edu"];
