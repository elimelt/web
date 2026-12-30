// The trips of one request, with and without an edge, and the map they are
// drawn on: everything seen from the viewer, so that distance reads as time.

import data from "../../../../../../../content/systems/networks/5-application/CDNs-experiments/places.json" with { type: "json" };

export interface Place {
  name: string;
  region: string;
  lat: number;
  lon: number;
}

export const PLACES: Place[] = data.places;
const RTT: number[][] = data.rtt;
/** What the viewer's own line adds to each of its round trips, assumed. */
export const LINE = 10;

export type Connection = "new" | "quic" | "open";
export const STEPS: Record<Connection, string[]> = {
  new: ["TCP", "TLS", "page"],
  quic: ["QUIC", "page"],
  open: ["page"],
};

const index = (name: string): number => {
  const i = PLACES.findIndex((p) => p.name === name);
  if (i < 0) throw new Error(`no city ${name}`);
  return i;
};
export const place = (name: string): Place => PLACES[index(name)];

/** Median round trip between two cities in ms; 0 within one. */
export const rtt = (a: string, b: string): number => RTT[index(a)][index(b)];

export interface Trip {
  to: "edge" | "origin";
  step: string;
  ms: number;
}
export interface Row {
  key: "direct" | "miss" | "hit";
  trips: Trip[];
  total: number;
}
export interface Choice {
  viewer: string;
  origin: string;
  edge: string;
  connection: Connection;
}

/** First byte of a small page: straight, through an edge without a copy, and with one. */
export function rows({ viewer, origin, edge, connection }: Choice): Row[] {
  const steps = STEPS[connection];
  const far = LINE + rtt(viewer, origin);
  const near = LINE + rtt(viewer, edge);
  const direct: Trip[] = steps.map((step) => ({ to: "origin", step, ms: far }));
  const hit: Trip[] = steps.map((step) => ({ to: "edge", step, ms: near }));
  // The edge asks over a connection to the origin that it already holds.
  const miss: Trip[] = [...hit, { to: "origin", step: "fetch", ms: rtt(edge, origin) }];
  const row = (key: Row["key"], trips: Trip[]): Row => ({ key, trips, total: trips.reduce((s, t) => s + t.ms, 0) });
  return [row("direct", direct), row("miss", miss), row("hit", hit)];
}

/** The longest any choice can take, so that every state is drawn on one scale. */
export const LONGEST = 3 * (LINE + Math.max(...RTT.flat()));

// The globe

export const EARTH = 6371; // km
export const HALFWAY = Math.PI * EARTH;
const rad = Math.PI / 180;
type LatLon = { lat: number; lon: number };

export function kilometres(a: LatLon, b: LatLon): number {
  const s = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Kilometres that light in glass covers in one millisecond of a round trip, there and back. */
export const KM_PER_MS = 100;

/** Azimuthal equidistant: x east and y north of the centre, in km, true along every line from it. */
export function project(centre: LatLon, p: LatLon): [number, number] {
  const d = kilometres(centre, p);
  const l = (p.lon - centre.lon) * rad;
  const y = Math.cos(centre.lat * rad) * Math.sin(p.lat * rad) - Math.sin(centre.lat * rad) * Math.cos(p.lat * rad) * Math.cos(l);
  const x = Math.sin(l) * Math.cos(p.lat * rad);
  const h = Math.hypot(x, y);
  return h < 1e-9 ? [0, 0] : [(x / h) * d, (y / h) * d];
}

export function inside(ring: number[], lon: number, lat: number): boolean {
  let odd = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [x1, y1, x2, y2] = [ring[i] / 10, ring[i + 1] / 10, ring[j] / 10, ring[j + 1] / 10];
    if (y1 > lat !== y2 > lat && lon < ((x2 - x1) * (lat - y1)) / (y2 - y1) + x1) odd = !odd;
  }
  return odd;
}

/** A ring of lon, lat in tenths of a degree, seen from centre. `round` says that it surrounds the point opposite. */
export function outline(centre: LatLon, ring: number[]): { points: [number, number][]; round: boolean } {
  const points: [number, number][] = [];
  for (let i = 0; i < ring.length; i += 2) {
    const [lon1, lat1] = [ring[i] / 10, ring[i + 1] / 10];
    const j = (i + 2) % ring.length;
    const [lon2, lat2] = [ring[j] / 10, ring[j + 1] / 10];
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(lon2 - lon1), Math.abs(lat2 - lat1)) / 6));
    for (let k = 0; k < n; k++) points.push(project(centre, { lon: lon1 + ((lon2 - lon1) * k) / n, lat: lat1 + ((lat2 - lat1) * k) / n }));
  }
  const opposite = ((centre.lon + 360) % 360) - 180;
  return { points, round: inside(ring, opposite, -centre.lat) };
}

/** Points along the shortest way from a to b. */
export function shortest(a: LatLon, b: LatLon, n = 40): LatLon[] {
  const v = ({ lat, lon }: LatLon) => [Math.cos(lat * rad) * Math.cos(lon * rad), Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad)];
  const [p, q] = [v(a), v(b)];
  const w = kilometres(a, b) / EARTH;
  if (w < 1e-6) return [a, b];
  return Array.from({ length: n + 1 }, (_, i) => {
    const [s, t] = [Math.sin((1 - i / n) * w) / Math.sin(w), Math.sin((i / n) * w) / Math.sin(w)];
    const [x, y, z] = p.map((c, k) => c * s + q[k] * t);
    return { lat: Math.atan2(z, Math.hypot(x, y)) / rad, lon: Math.atan2(y, x) / rad };
  });
}
