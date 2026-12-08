// IVF search over recorded per-user data, free of the DOM.
//
// The index is IVFFlat: k-means splits the item vectors into nlist lists, a
// query ranks the lists by the inner product of its vector with each list's
// centroid, and every vector in the first nprobe lists is scored exactly. Since
// the scores inside the probed lists are exact, an item of the exact top-k is
// in the IVF top-k exactly when its list is probed, and the held-out item is in
// the IVF top-k exactly when its list is probed and fewer than k unseen items in
// the probed lists score above it. The data file records, per user, the probe
// order of the lists, the list of each exact top-200 item and, per list, how
// many unseen items score above the held-out book (capped at 255, which is
// above every k offered, so the comparison with k stays exact).

export interface RawData {
  nItems: number;
  nlist: number;
  kmax: number;
  ks: number[];
  users: number;
  sizes: number[];
  order: string;
  top: string;
  hList: number[];
  hAbove: string;
  titles: string[];
}

export interface IvfData {
  nItems: number;
  nlist: number;
  kmax: number;
  ks: number[];
  users: number;
  sizes: number[];
  /** order[u * nlist + r] = list probed r-th for user u */
  order: Uint8Array;
  /** rank[u * nlist + l] = position of list l in user u's probe order */
  rank: Uint8Array;
  /** top[u * kmax + i] = list holding the user's i-th exact result */
  top: Uint8Array;
  hList: number[];
  hAbove: Uint8Array;
  titles: string[];
}

export const NPROBES = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 100];

function bytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function decode(raw: RawData): IvfData {
  const order = bytes(raw.order);
  const top = bytes(raw.top);
  const hAbove = bytes(raw.hAbove);
  const { users, nlist, kmax } = raw;
  if (order.length !== users * nlist || top.length !== users * kmax || hAbove.length !== users * nlist)
    throw new Error("IVF data has the wrong length");
  const rank = new Uint8Array(users * nlist);
  for (let u = 0; u < users; u++)
    for (let r = 0; r < nlist; r++) rank[u * nlist + order[u * nlist + r]] = r;
  return { ...raw, order, rank, top, hAbove };
}

export interface ListBar {
  list: number;
  size: number;
  /** exact top-k items in this list */
  hits: number;
  probed: boolean;
  heldOut: boolean;
}

export interface UserResult {
  scanned: number;
  found: number;
  held: boolean;
  exactHeld: boolean;
  /** lists in this user's probe order */
  bars: ListBar[];
}

export function queryUser(d: IvfData, u: number, nprobe: number, k: number): UserResult {
  const { nlist, kmax } = d;
  const rank = d.rank.subarray(u * nlist, (u + 1) * nlist);
  const hits = new Array<number>(nlist).fill(0);
  let found = 0;
  for (let i = 0; i < k; i++) {
    const l = d.top[u * kmax + i];
    hits[l]++;
    if (rank[l] < nprobe) found++;
  }
  let scanned = 0;
  let aboveProbed = 0;
  let aboveAll = 0;
  const bars: ListBar[] = [];
  for (let r = 0; r < nlist; r++) {
    const l = d.order[u * nlist + r];
    const probed = r < nprobe;
    const a = d.hAbove[u * nlist + l];
    aboveAll += a;
    if (probed) {
      scanned += d.sizes[l];
      aboveProbed += a;
    }
    bars.push({ list: l, size: d.sizes[l], hits: hits[l], probed, heldOut: l === d.hList[u] });
  }
  const held = rank[d.hList[u]] < nprobe && aboveProbed < k;
  return { scanned, found, held, exactHeld: aboveAll < k, bars };
}

export interface Aggregate {
  nprobe: number;
  /** mean recall@k against exact search */
  recall: number;
  /** share of users whose held-out book is in the IVF top-k */
  held: number;
  /** same for exact search */
  exactHeld: number;
  /** mean vectors scanned */
  scanned: number;
}

export function aggregate(d: IvfData, nprobe: number, k: number): Aggregate {
  let f = 0;
  let h = 0;
  let e = 0;
  let s = 0;
  for (let u = 0; u < d.users; u++) {
    const r = queryUser(d, u, nprobe, k);
    f += r.found;
    h += r.held ? 1 : 0;
    e += r.exactHeld ? 1 : 0;
    s += r.scanned;
  }
  return { nprobe, recall: f / (k * d.users), held: h / d.users, exactHeld: e / d.users, scanned: s / d.users };
}

export function curve(d: IvfData, k: number): Aggregate[] {
  return NPROBES.map((p) => aggregate(d, p, k));
}

/** largest number of exact top-k items any user has in one list */
export function maxHits(d: IvfData, k: number): number {
  let m = 0;
  for (let u = 0; u < d.users; u++) {
    const c = new Array<number>(d.nlist).fill(0);
    for (let i = 0; i < k; i++) c[d.top[u * d.kmax + i]]++;
    for (const v of c) if (v > m) m = v;
  }
  return m;
}

export interface Settings {
  user: number;
  /** index into NPROBES */
  p: number;
  k: number;
}

// The figure opens on user 111 of 128 (index 110), nprobe 8, k 100: a user whose
// recall at nprobe 8 (0.62) is close to the 10,000-user mean (0.62) and whose
// held-out book exact search retrieves but nprobe 8 misses, so the default view
// shows the loss the curve below averages. Any user is one click away.
export const DEFAULTS: Settings = { user: 110, p: 5, k: 100 };
