// SWIM's failure detector (Das, Gupta and Motivala 2002, section 3.1) on a
// small group whose individual links can be lossy or cut, free of the DOM.
//
// In each protocol period every live member pings one member chosen
// uniformly at random. The ping and its ack each cross the link between the
// two and are lost independently with that link's loss rate. If either is
// lost the prober sends ping-req to k other members chosen at random, each of
// which pings the target and relays the ack: four messages over two links. A
// probe fails when the direct exchange and all k indirect ones fail, and the
// prober then suspects the target. A crashed member never answers and never
// helps.

import { mulberry32 } from "../../shared/random";

export const N = 8;
export type Link = "ok" | "lossy" | "cut";
export const LOSS: Record<Link, number> = { ok: 0, lossy: 0.4, cut: 1 };
export const NEXT: Record<Link, Link> = { ok: "lossy", lossy: "cut", cut: "ok" };

export interface Net {
  /** links[i][j] for i < j; links[j][i] mirrors it. */
  links: Link[][];
  crashed: boolean[];
}

export const emptyNet = (n = N): Net => ({
  links: Array.from({ length: n }, () => Array.from({ length: n }, () => "ok" as Link)),
  crashed: new Array(n).fill(false),
});

export const loss = (net: Net, i: number, j: number): number => LOSS[net.links[i][j]];

export function setLink(net: Net, i: number, j: number, l: Link): Net {
  const links = net.links.map((row) => [...row]);
  links[i][j] = l;
  links[j][i] = l;
  return { ...net, links };
}

export const toggleCrash = (net: Net, i: number): Net => ({ ...net, crashed: net.crashed.map((c, k) => (k === i ? !c : c)) });

type Rand = () => number;

const delivered = (net: Net, a: number, b: number, rand: Rand) => rand() >= loss(net, a, b);

/** k distinct helpers drawn uniformly from the pool (partial Fisher-Yates). */
function choose(pool: number[], k: number, rand: Rand): number[] {
  const p = [...pool];
  const m = Math.min(k, p.length);
  for (let s = 0; s < m; s++) {
    const r = s + Math.floor(rand() * (p.length - s));
    [p[s], p[r]] = [p[r], p[s]];
  }
  return p.slice(0, m);
}

/**
 * One probe of target j by prober i with k indirect probers drawn from
 * `pool`. Returns true if an ack reaches i, directly or through a helper.
 */
export function probe(net: Net, i: number, j: number, k: number, pool: number[], rand: Rand): boolean {
  if (net.crashed[j]) return false;
  if (delivered(net, i, j, rand) && delivered(net, j, i, rand)) return true;
  for (const h of choose(pool.filter((x) => x !== i && x !== j), k, rand)) {
    if (net.crashed[h]) continue;
    // ping-req i->h, ping h->j, ack j->h, ack h->i
    if (delivered(net, i, h, rand) && delivered(net, h, j, rand) && delivered(net, j, h, rand) && delivered(net, h, i, rand)) return true;
  }
  return false;
}

export interface FalseSuspicion {
  /** False suspicions per 100 protocol periods, summed over the group. */
  group: number;
  /** Per member: how often it is falsely suspected, per 100 periods. */
  member: number[];
  periods: number;
}

/**
 * Steady state: crashed members have already been detected and removed, so
 * live members probe, and ask for help from, live members only.
 */
export function simulateFalse(net: Net, k: number, periods = 3000, seed = 1): FalseSuspicion {
  const n = net.crashed.length;
  const rand = mulberry32(seed);
  const live = Array.from({ length: n }, (_, i) => i).filter((i) => !net.crashed[i]);
  const member = new Array(n).fill(0);
  let total = 0;
  if (live.length >= 2) {
    for (let t = 0; t < periods; t++) {
      for (const i of live) {
        const others = live.filter((x) => x !== i);
        const j = others[Math.floor(rand() * others.length)];
        if (!probe(net, i, j, k, live, rand)) {
          member[j] += 1;
          total += 1;
        }
      }
    }
  }
  const per = (x: number) => (100 * x) / periods;
  return { group: per(total), member: member.map(per), periods };
}

export interface Detection {
  /** Mean protocol periods from a crash to its first detection, over crashed members and trials. */
  mean: number;
  /** 95th percentile of the same. */
  p95: number;
  trials: number;
}

/**
 * Crashes happen at the start of period 1, when every member still lists
 * everyone. Each live member picks a target among the n - 1 others; the crash
 * is detected in the first period in which some live member picks it.
 */
export function simulateDetection(net: Net, trials = 2000, seed = 2): Detection | null {
  const n = net.crashed.length;
  const crashed = net.crashed.flatMap((c, i) => (c ? [i] : []));
  const live = net.crashed.flatMap((c, i) => (c ? [] : [i]));
  if (!crashed.length || !live.length) return null;
  const rand = mulberry32(seed);
  const times: number[] = [];
  for (let t = 0; t < trials; t++) {
    for (const c of crashed) {
      let period = 0;
      for (let hit = false; !hit && period < 10_000; ) {
        period++;
        for (const i of live) {
          let j = Math.floor(rand() * (n - 1));
          if (j >= i) j++;
          if (j === c) hit = true;
        }
      }
      times.push(period);
    }
  }
  times.sort((a, b) => a - b);
  return { mean: times.reduce((a, b) => a + b, 0) / times.length, p95: times[Math.floor(0.95 * (times.length - 1))], trials };
}

/** The SWIM paper's expected detection time in periods, 1 / (1 - (1 - 1/(n-1))^live). */
export const expectedDetection = (n: number, live: number): number => 1 / (1 - Math.pow(1 - 1 / (n - 1), live));

/** The figure's starting network: P2 has two cut and two lossy links, P6-P8 is lossy, P7 has crashed. */
export function startNet(): Net {
  let net = emptyNet();
  net = setLink(net, 0, 1, "cut");
  net = setLink(net, 1, 4, "cut");
  net = setLink(net, 1, 2, "lossy");
  net = setLink(net, 1, 3, "lossy");
  net = setLink(net, 5, 7, "lossy");
  net = toggleCrash(net, 6);
  return net;
}
export const DEFAULT_K = 3;
