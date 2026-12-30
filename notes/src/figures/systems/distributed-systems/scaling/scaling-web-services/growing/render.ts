// The drawings of one site as it grows. A band is as wide as the reads it
// carries, and the database as wide as the reads it can serve, on one scale.

import { cached, DATABASE_READS, lost, movedShare, ms, passed, split, trips, type Load } from "./model.ts";

const W = 340;
const unit = 300 / 200_000; // units of width per read a second
const f = (x: number): string => String(Math.round(x * 100) / 100);
export const n = (x: number): string => Math.round(x).toLocaleString("en-US");

/** A band that runs from one stretch of width at y0 to another at y1. */
const band = (x0: number, y0: number, w: number, x1: number, y1: number): string => {
  const m = (y0 + y1) / 2;
  return `M${f(x0)} ${f(y0)}C${f(x0)} ${f(m)} ${f(x1)} ${f(m)} ${f(x1)} ${f(y1)}H${f(x1 + w)}C${f(x1 + w)} ${f(m)} ${f(x0 + w)} ${f(m)} ${f(x0 + w)} ${f(y0)}Z`;
};
const text = (x: number, y: number, s: string, cls = "", end = false): string =>
  `<text x="${f(x)}" y="${f(y)}"${cls ? ` class="${cls}"` : ""}${end ? ' text-anchor="end"' : ""}>${s}</text>`;

const Y = { front: 20, caches: 104, cacheEnd: 138, db: 214, dbEnd: 242 };

function tiers(l: Load, said: string, gone = false): string {
  const out: string[] = [];
  const room = DATABASE_READS * unit;

  out.push(text(0, 11, `${n(l.frontEnds)} front ends`, "ws-name"), text(W, 11, `${n(l.pages)} pages/s`, "", true));
  for (let i = 0; i < l.frontEnds; i++) out.push(`<rect class="ws-front" x="${f((i % 20) * 17 + 0.75)}" y="${f(Y.front + Math.floor(i / 20) * 17)}" width="13.5" height="13.5" rx="2"/>`);
  const from = Y.front + 2 * 17;

  if (!l.caches.length) {
    out.push(`<path class="ws-flow" d="${band(0, from - 17, l.database * unit, 0, Y.db)}"/>`);
  } else {
    let x = 0; // where the next server starts
    let at = 0; // how much of the database's width is already used
    const flows: string[] = [];
    const boxes: string[] = [];
    /** Reads that leave a stretch of a server for the database: those that fit, then those that don't. */
    const down = (x0: number, w: number): void => {
      const fits = Math.max(0, Math.min(w, room - at));
      if (fits > 0.01) flows.push(`<path class="ws-flow" d="${band(x0, Y.cacheEnd, fits, at, Y.db)}"/>`);
      if (w - fits > 0.01) flows.push(`<path class="ws-spill" d="${band(x0 + fits, Y.cacheEnd, w - fits, at + fits, Y.db)}"/>`);
      at += w;
    };
    for (const c of l.caches) {
      const w = c.reads * unit;
      const fresh = c.moved * unit;
      const warm = w - fresh;
      flows.push(`<path class="ws-flow" d="${band(x, from, w, x, Y.caches)}"/>`);
      down(x, passed(c) * unit - fresh);
      if (fresh) down(x + warm, fresh);
      const h = Y.cacheEnd - Y.caches;
      if (fresh) boxes.push(`<rect class="ws-new" x="${f(x + 1.75)}" y="${Y.caches + 0.75}" width="${f(w - 3.5)}" height="${h - 1.5}" rx="3"/>`);
      boxes.push(`<rect class="ws-cache" x="${f(x + 1)}" y="${Y.caches}" width="${f((fresh ? warm + 1 : w) - 2)}" height="${h}" rx="3"/>`);
      const onNew = fresh > warm;
      boxes.push(`<text class="${onNew ? "ws-new-word" : "ws-cache-word"}" x="${f(onNew ? x + warm + fresh / 2 : x + warm / 2)}" y="${Y.caches + 21}" text-anchor="middle">cache</text>`);
      x += w;
    }
    if (gone) out.push(`<rect class="ws-gone" x="305" y="${Y.caches + 0.75}" width="34" height="${Y.cacheEnd - Y.caches - 1.5}" rx="3"/>${text(322, Y.caches + 21, "lost", "ws-gone-word").replace("<text", '<text text-anchor="middle"')}`);
    out.push(...flows, ...boxes);
    out.push(text(8, Y.caches - 21, `${n(l.reads)} reads/s`));
  }
  out.push(`<rect class="ws-db" x="0.75" y="${Y.db}" width="${f(room - 1.5)}" height="${Y.dbEnd - Y.db}" rx="2"/>`);
  const over = l.database - DATABASE_READS;
  const ink = over > 0 ? "ws-over" : "";
  out.push(text(room + 9, Y.db + 12, `database, serves ${n(DATABASE_READS)}`, "ws-name"));
  const state = over > 0 ? `${f(Math.round((l.database / DATABASE_READS) * 10) / 10)} times that` : over === 0 ? "full" : "half of that";
  out.push(text(room + 9, Y.db + 27, `${n(l.database)} reads/s arrive: ${state}`, ink));
  return `<svg viewBox="0 0 ${W} 246" role="img" aria-label="${said}">${out.join("")}</svg>`;
}

function copied(): string {
  const box = (x: number, who: string, reviews: string[]): string =>
    `<rect class="ws-machine" x="${x}" y="48" width="160" height="146" rx="5"/>
<rect class="ws-front" x="${x + 10}" y="58" width="140" height="26" rx="3"/>${text(x + 18, 75, "program")}
<rect class="ws-only" x="${x + 10}" y="90" width="140" height="38" rx="3"/>${text(x + 18, 105, "signed in", "ws-name")}${text(x + 18, 121, who)}
<rect class="ws-only" x="${x + 10}" y="134" width="140" height="50" rx="3"/>${text(x + 18, 149, "database", "ws-name")}${reviews.map((r, i) => text(x + 18, 164 + i * 14, r)).join("")}`;
  const arrow = (x: number, y0: number, y1: number): string => `<path class="ws-arrow" d="M${x} ${y0}V${y1 - 1}m-3.5 -4.5l3.5 4.5l3.5 -4.5"/>`;
  return `<svg viewBox="0 0 ${W} 234" role="img" aria-label="Two machines, each with a program, a list of who is signed in and a database. A reader signs in and posts a review on the first. The next request reaches the second, which has neither the sign-in nor the review.">
${text(0, 11, "1. sign in, post a review")}${arrow(80, 18, 46)}${text(W, 11, "2. open the trail again", "", true)}${arrow(260, 18, 46)}
${box(0, "reader 7", ["Ridge Loop, 12 km", "“Bridge is out”"])}${box(180, "nobody", ["Ridge Loop, 12 km"])}
${arrow(260, 196, 216)}${text(W, 231, "“Please sign in. No reviews yet.”", "ws-over", true)}</svg>`;
}

const pair = (a: [string, string], b: [string, string]): string =>
  `<div class="ws-pair">${[a, b].map(([title, svg]) => `<div><p class="ws-title">${title}</p>${svg}</div>`).join("")}</div>`;

const key = (...items: [string, string][]): string => `<p class="ws-key">${items.map(([cls, s]) => `<span><i class="${cls}"></i> ${s}</span>`).join(" ")}</p>`;
const ONLY: [string, string] = ["ws-k-only", "lasting state"];
const AGAIN: [string, string] = ["ws-k-cache", "copies of database rows"];
const NOTHING: [string, string] = ["ws-k-front", "no lasting state"];

function edge(): string {
  const most = Math.max(...trips.map(ms));
  const rows = trips
    .map((t) => {
      const part = (cls: string, count: number, each: number) => Array.from({ length: count }, () => `<i class="${cls}" style="width:${f((each / most) * 100)}%"></i>`).join("");
      return `<li><p>${t.name}: <b>${ms(t)} ms</b></p><div class="ws-bar" aria-hidden="true">${part("ws-near", t.near, 10)}${part("ws-far", t.far, 80)}</div></li>`;
    })
    .join("");
  return `<ol class="ws-trips">${rows}</ol>${key(["ws-far", "a round trip to the data center, 80 ms"], ["ws-near", "a round trip to the edge, 10 ms"])}`;
}

const PAGES = 20_000;
export const drawings = {
  copied: () => `<div class="ws-one">${copied()}</div>${key(ONLY, NOTHING)}`,
  cached: () =>
    pair(
      ["Without a cache", tiers(split(2000), "Four front ends send 20,000 reads a second to the database, which can serve 20,000.")],
      ["With a cache, at ten times the traffic", tiers(cached(PAGES, 4), "Forty front ends send 200,000 reads a second to four cache servers. 10,000 of them miss and reach the database, which can serve 20,000.")],
    ) + key(ONLY, AGAIN, NOTHING) + `<p class="ws-key">A band is as wide as the reads it carries, and the database as wide as the reads it can serve.</p>`,
  edge,
  flooded: () =>
    pair(
      ["Keys placed by consistent hashing", tiers(lost(PAGES, 4), "One of four cache servers is lost. A quarter of the keys at each of the other three are new there. 57,500 reads a second reach the database, which can serve 20,000.", true)],
      ["Keys placed by hash mod n", tiers(cached(PAGES, 3, movedShare.modulo(3)), "One of four cache servers is lost. Three quarters of the keys at each of the other three are new there. 152,500 reads a second reach the database, which can serve 20,000.", true)],
    ) + key(["ws-k-cache", "entries still there"], ["ws-k-new", "keys that just moved here, no entries yet"], ["ws-k-spill", "more than the database can serve"]),
};
