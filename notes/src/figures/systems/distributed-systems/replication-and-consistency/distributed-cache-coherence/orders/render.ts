// Markup for the figure: the programs as lines to press, what each place
// holds, and a small strip for every order there is.

import { esc } from "#lib/format.ts";
import { actorOf, allOrders, finished, hasReplica, NEW, OLD, play, PROGRAMS, ready, usesTokens, type Actor, type Program, type Step } from "./model.ts";

export interface View {
  program: Program;
  order: string;
  seen: Set<string>;
  /** Show what the programs left behind, before the reader has run anything. */
  evidence: boolean;
  /** The programs to choose from under the figure; one with the swap button has none. */
  choices?: Program[];
}

export const CHOICES: Partial<Record<Program, string>> = { token: "one database", replica: "pages read a replica", log: "the replica sends the delete" };

type Line = [Step | "", string];
export function code(p: Program): [Actor, string, Line[]][] {
  const t = usesTokens(p);
  const read = `  p = ${hasReplica(p) ? "replica" : "db"}.read(k)`;
  // With tokens this is page.py in the experiments folder. The loop has no
  // step: with one page nobody else can be holding the token.
  const page: Line[] = t
    ? [
        ["G", "p, t = cache.get(k)"],
        ["", "while t == WAIT:"],
        ["", "  sleep(0.1)"],
        ["", "  p, t = cache.get(k)"],
        ["", "if p is None:"],
        ["R", read],
        ["S", "  cache.set(k, p, t)"],
      ]
    : [
        ["G", "p = cache.get(k)"],
        ["", "if p is None:"],
        ["R", read],
        ["S", "  cache.set(k, p)"],
      ];
  const text: Record<string, string> = { W: `db.write(k, ${NEW})`, D: "cache.delete(k)", C: `replica gets ${NEW}` };
  const lines = (a: Actor): Line[] => PROGRAMS[p][a]!.map((s) => [s, text[s]]);
  const out: [Actor, string, Line[]][] = [
    ["page", "A page shows the price", page],
    ["shop", "The shop changes it", lines("shop")],
  ];
  if (PROGRAMS[p].copy) out.push(["copy", "The replica follows", lines("copy")]);
  return out;
}

const SAY: Record<Step, string> = { G: "the page asks the cache", R: "the page reads the database", S: "the page fills the cache", W: "the shop writes the database", D: "the price is deleted from the cache", C: "the replica gets the new price" };

export function codeHtml(v: View, live: boolean): string {
  const next = live ? ready(v.program, v.evidence ? "" : v.order) : [];
  return code(v.program)
    .map(([actor, name, lines]) => {
      const rows = lines
        .map(([step, text]) => {
          const at = step ? v.order.indexOf(step) : -1;
          const n = v.evidence && step ? "?" : at < 0 ? "" : String(at + 1);
          const inner = `<span class="co-n">${n}</span><code>${esc(text)}</code>`;
          if (!step) return `<span class="co-line co-still">${inner}</span>`;
          const can = next.includes(step);
          return `<button type="button" class="co-line${can ? " co-next" : ""}" data-step="${step}" ${can ? "" : "disabled"} aria-label="${can ? "Run" : at < 0 ? "Not yet" : `Step ${at + 1}`}: ${esc(text.trim())}">${inner}</button>`;
        })
        .join("");
      const swap = actor === "shop" && !v.choices ? `<button type="button" class="co-small co-swap" name="swap" ${live ? "" : "disabled"}>Swap these two lines</button>` : "";
      return `<div class="co-prog co-${actor}"><p class="co-name">${name}</p>${rows}${swap}</div>`;
    })
    .join("");
}

const tag = (n: number | null, none: string): string => (n === null ? `<b class="co-none">${none}</b>` : `<b class="${n === OLD ? "co-old" : "co-new"}">${n}</b>`);

export function stateHtml(v: View): string {
  const s = play(v.program, v.order);
  if (v.evidence) return [["Database", tag(NEW, "")], ["Cache", tag(OLD, "")], ["The page's <code>p</code>", tag(null, "gone")]].map(([k, b]) => `<div><span>${k}</span>${b}</div>`).join("");
  const cells: [string, string][] = [["Database", tag(s.db, "")]];
  if (hasReplica(v.program)) cells.push(["Replica", tag(s.replica, "")]);
  cells.push(["Cache", tag(s.cache, "empty")]);
  if (usesTokens(v.program)) cells.push(["Token out", `<b class="co-none">${s.token === null ? "none" : "one"}</b>`]);
  cells.push(["The page's <code>p</code>", tag(s.price, "nothing yet")]);
  return cells.map(([k, b]) => `<div><span>${k}</span>${b}</div>`).join("");
}

/** What the last step did, and how things stand once every program is done. */
export function sentence(v: View): string {
  const { program: p, order } = v;
  if (v.evidence) return "Both programs ran once, from an empty cache and a price of 40. Press the lines in the order that ends like this.";
  if (!order) return `The price is ${OLD} and the cache is empty. Press a marked line to run it.`;
  const s = play(p, order);
  const before = play(p, order.slice(0, -1));
  const step = order.at(-1) as Step;
  const did = {
    G: usesTokens(p) ? "The cache has no price. It gives the page a token." : "The cache has no price.",
    R: `The page is holding ${s.price}.`,
    S: s.refused ? `The cache refuses the page's ${s.price}, because its token was thrown away.` : `The cache takes the page's ${s.price}.`,
    W: `The database says ${NEW}.`,
    D: before.cache !== null ? `The cache drops its ${before.cache}.` : before.token !== null ? "The cache had no price to delete, but it throws the token away." : "There was nothing in the cache to delete.",
    C: `The replica has ${NEW} now.`,
  }[step];
  if (!finished(p, order)) return did;
  const end = s.cache === OLD ? `<strong>Every program is done, and the cache still says ${OLD}.</strong>` : s.cache === NEW ? "Every program is done, and the cache is right." : `Every program is done, and the next page will fetch ${NEW}.`;
  return `${did} ${end}`;
}

const LANES: Actor[] = ["page", "shop", "copy"];
export function stripsHtml(v: View): string {
  const all = allOrders(v.program);
  const lanes = LANES.filter((a) => PROGRAMS[v.program][a]);
  const n = all[0].length;
  const [w, h] = [n * 6, lanes.length * 8];
  return all
    .map((o) => {
      const base = lanes.map((_, i) => `<path class="co-lane" d="M0 ${i * 8 + 4}H${w}"/>`).join("");
      if (!v.seen.has(o)) return `<button type="button" class="co-strip" disabled aria-label="An order not tried yet"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${base}</svg><span>?</span></button>`;
      const cache = play(v.program, o).cache;
      const cells = [...o].map((x, i) => `<rect x="${i * 6 + 0.4}" y="${lanes.indexOf(actorOf(v.program, x as Step)) * 8 + 1}" width="5.2" height="6" rx="1"/>`).join("");
      const kind = cache === OLD ? " co-bad" : "";
      const now = !v.evidence && o === v.order;
      const label = `${[...o].map((x) => SAY[x as Step]).join(", ")}. The cache ends ${cache === null ? "empty" : `with ${cache}`}.`;
      return `<button type="button" class="co-strip${kind}" value="${o}"${now ? ' aria-current="true"' : ""} aria-label="${esc(label)}"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${base}${cells}</svg><span>${cache ?? "empty"}</span></button>`;
    })
    .join("");
}

export function countHtml(v: View): string {
  const all = allOrders(v.program);
  const bad = [...v.seen].filter((o) => play(v.program, o).cache === OLD).length;
  const k = v.seen.size;
  return k === all.length ? `All ${k} orders: <b>${bad || "none"}</b> leave${bad === 1 ? "s" : ""} ${OLD} in the cache.` : `${k} of ${all.length} orders tried${k ? `, ${bad || "none"} left ${OLD} in the cache` : ""}.`;
}

export const choicesHtml = (v: View, live: boolean): string =>
  (v.choices ?? []).map((c) => `<button type="button" name="program" value="${c}" aria-pressed="${c === v.program}" ${live ? "" : "disabled"}>${CHOICES[c]}</button>`).join("");

export const thirdLane = (v: View): string => (PROGRAMS[v.program].copy ? ", the shop's below it and the replica's at the bottom" : " and the shop's below it");

export function render(v: View): string {
  const d = "disabled";
  return `${v.choices ? `<div class="co-choices" role="group" aria-label="Where pages read, and who deletes">${choicesHtml(v, false)}</div>` : ""}
<div class="co-code" data-part="code">${codeHtml(v, false)}</div>
<div class="co-state" data-part="state">${stateHtml(v)}</div>
<p class="co-say" data-part="say" aria-live="polite">${sentence(v)}</p>
<div class="co-moves"><button type="button" class="co-small" name="back" ${d}>Step back</button> <button type="button" class="co-small" name="again" ${d}>Start again</button></div>
<div class="co-foot"><span data-part="count">${countHtml(v)}</span> <button type="button" class="co-small" name="all" ${d}>Show them all</button></div>
<div class="co-strips" data-part="strips" data-lanes="${Object.keys(PROGRAMS[v.program]).length}">${stripsHtml(v)}</div>
<p class="co-key">One strip per order, read from left to right, with the page's steps on the top line<span data-part="third">${thirdLane(v)}</span>. Under it stands what the cache holds at the end.</p>`;
}
