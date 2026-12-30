// The two questions a request has to pass in every zone, read from the text of
// /proc/buddyinfo and /proc/zoneinfo. The check is __zone_watermark_ok() in
// Linux 7.4, for an ordinary request that may use any zone up to Normal.

export const ORDERS = 11;

export interface Zone {
  name: string;
  /** Free blocks of 1, 2, 4 ... 1024 pages. */
  counts: number[];
  /** Pages that must stay free: the zone's min watermark. */
  min: number;
  /** Pages kept back from requests that could have used a higher zone. */
  reserve: number;
}
export type Answer = "yes" | "few" | "none";

const key = (line: string) => line.match(/Node\s+(\d+),\s*zone\s+(\S+)/);

/** Reads buddyinfo lines and, where they are there, the min and protection lines of zoneinfo. */
export function parse(text: string): Zone[] {
  const zones = new Map<string, Zone>();
  const limits = new Map<string, { min: number; protection: number[] }>();
  const order: string[] = [];
  const nodes = new Set<string>();
  let now = "";
  for (const line of text.slice(0, 20000).split("\n")) {
    const k = key(line);
    if (k) {
      now = `${k[1]} ${k[2]}`;
      const rest = line.slice(line.indexOf(k[0]) + k[0].length).trim();
      const counts = rest.split(/\s+/).map(Number);
      if (rest && counts.length >= 2 && counts.every((n) => Number.isSafeInteger(n) && n >= 0)) {
        nodes.add(k[1]);
        zones.set(now, { name: k[2], counts: Array.from({ length: ORDERS }, (_, i) => counts[i] ?? 0), min: 0, reserve: 0 });
      } else {
        if (!limits.has(now)) order.push(now);
        limits.set(now, { min: 0, protection: [] });
      }
      continue;
    }
    const min = line.match(/^\s*min\s+(\d+)\s*$/);
    const prot = line.match(/protection:\s*\(([\d,\s]+)\)/);
    const l = limits.get(now);
    if (min && l) l.min = Number(min[1]);
    if (prot && l) l.protection = prot[1].split(",").map(Number);
  }
  for (const [id, z] of zones) {
    const node = id.split(" ")[0];
    if (nodes.size > 1) z.name = `${z.name}, node ${node}`;
    const l = limits.get(id);
    if (!l) continue;
    const normal = order.filter((o) => o.startsWith(`${node} `)).findIndex((o) => o.endsWith(" Normal"));
    z.min = l.min;
    z.reserve = l.protection[normal] ?? 0;
  }
  return [...zones.values()];
}

export const freePages = (z: Zone): number => z.counts.reduce((s, n, o) => s + n * 2 ** o, 0);

/** Of the zone's free pages, the part that lies in blocks of at least this order. */
export function usable(z: Zone, order: number): number {
  const all = freePages(z);
  return all ? z.counts.reduce((s, n, o) => s + (o >= order ? n * 2 ** o : 0), 0) / all : 0;
}

/** First question, how many: `few`. Second, how large: `none`. */
export function ask(z: Zone, order: number): Answer {
  if (freePages(z) - (2 ** order - 1) <= z.min + z.reserve) return "few";
  if (order === 0) return "yes";
  return z.counts.slice(order).some((n) => n > 0) ? "yes" : "none";
}
